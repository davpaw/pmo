/**
 * Data dictionary model (step 3.10.1). One description of what an entity is, built on the entity design standard
 * (entity-design.js) and the vocabulary registry (vocabularies.js), so every workspace describes its entities the same
 * way and a college can create, extend or descend from a delivered one without touching it.
 *
 * What the model fixes:
 *  - An ENTITY has an owning module and workspace, a version, a status, attributes, relationships, business keys and a
 *    lifecycle. Its `kind` says where it came from: `delivered` (shipped, may extend another delivered entity),
 *    `institution` (created by a college, extends nothing) or `descendant` (created by a college, extends one entity).
 *  - An ATTRIBUTE has a cardinality: `one` (exactly one), `optional` (zero or one) or `many` (a list, with optional
 *    minItems and maxItems). A repeating structured value, such as a person's addresses, is a many-valued attribute of a
 *    COMPOSITE TYPE: one address is one value (type, lines, locality, ..., valid_from, valid_to, preferred), and a person
 *    holds a list of them. A many-valued attribute may declare effective dating, a preferred rule and an ordering; those
 *    need the composite to carry `valid_from`, `valid_to` and `preferred` parts.
 *  - A many-valued attribute loads from a file as a CHILD ENTITY keyed to its parent (`person_addresses`), never as
 *    numbered columns (childEntityId, describeChildEntity).
 *  - Inheritance is single: an entity extends at most one entity and inherits its attributes, relationships, keys and
 *    lifecycle. Composite types give reuse without multiple inheritance. A descendant adds attributes and may TIGHTEN an
 *    inherited one (restated with `tightens: true`); it never removes, retypes or widens it (checkTightening).
 *  - Layers: `delivered` names are reserved (they never start with `x_`); everything a college adds carries its customer
 *    namespace prefix (`x_<college>_`), so a delivered name added later can never collide with a customer name. A college
 *    can also EXTEND a delivered entity with an `extension` record that adds prefixed attributes to it without editing it.
 *  - resolveEntity returns an entity's effective attributes with the layer and entity each came from, deterministically.
 *  - classifyChange says whether a change to an entity is additive, breaking or refused (used by step 3.10.9).
 *  - validateRecord checks a record against a resolved entity and returns reasons that never contain a record value.
 *
 * The exact tightening rules (the ones a descendant is held to) are listed in TIGHTENING_RULES. Everything here is pure:
 * no storage, no routes (those are step 3.10.3).
 */
import {
  CLASSIFICATIONS, FIELD_TYPES, LIFECYCLE_STATES, PMO_PRIVACY_ORDER, RECORD_ENVELOPE, SUPPLY_KINDS, expectsVocabulary, pmoClassCeiling, validateEntityDesign,
} from './entity-design.js'
import { CURRENCIES, normaliseValue, resolveVocabulary, validateCalendarDate, validateMoment } from './vocabularies.js'

export const DATA_DICTIONARY_VERSION = '2026-11-08.data-dictionary.v1'

export const ENTITY_KINDS = Object.freeze(['delivered', 'institution', 'descendant'])
export const ENTITY_STATUSES = Object.freeze(['draft', 'in-review', 'approved', 'deprecated', 'retired'])
export const CARDINALITIES = Object.freeze(['one', 'optional', 'many'])
export const ATTRIBUTE_TYPES = Object.freeze([...FIELD_TYPES, 'composite'])
export const RELATIONSHIP_OWNERSHIP = Object.freeze(['references', 'owns'])
/** In order of strictness: each rule implies the one before it. */
export const PREFERRED_RULES = Object.freeze(['none', 'at-most-one', 'exactly-one-when-present'])
export const ORDERINGS = Object.freeze(['none', 'preferred-first', 'newest-first'])
export const UNLISTED_MODES = Object.freeze(['accept', 'reject'])
/** The parts a composite must carry for a many-valued attribute to use effective dating or a preferred rule. */
export const PERIOD_PARTS = Object.freeze({ validFrom: 'valid_from', validTo: 'valid_to', preferred: 'preferred' })

/** A college's namespace, chosen at setup. Every name a college adds starts with it; delivered names never start with `x_`. */
export const CUSTOMER_NAMESPACE = /^x_[a-z][a-z0-9]{1,15}_$/
export const RESERVED_PREFIX = 'x_'
export const NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/
/** Lower-case words that mean something on plain objects; refused as names even though they fit the pattern. */
export const RESERVED_NAMES = Object.freeze(['constructor', 'prototype', 'tostring', 'valueof', 'hasownproperty', 'isprototypeof', 'propertyisenumerable', 'tolocalestring'])
export const LIMITS = Object.freeze({ depth: 5, attributes: 200, relationships: 50, parts: 40, titleLength: 120, descriptionLength: 500, patternLength: 200, patternInputLength: 1000, stringLength: 200, textLength: 5000, items: 1000, compositeDepth: 3 })

/** The exact rules a descendant is held to when it restates an inherited attribute with `tightens: true`. */
export const TIGHTENING_RULES = Object.freeze({
  cardinality: 'The allowed count may only shrink: one inside optional inside many. A single-valued attribute never becomes a list and a list never becomes single (that changes how every reader sees the value). For a list, minItems may only rise and maxItems only fall.',
  type: 'The type (and the composite type of a composite) never changes.',
  vocabulary: 'The vocabulary never changes (a different code set with the same values is a different meaning). allowedValues may only shrink to a subset of the parent\'s allowed values, and must be vocabulary value ids, not legacy spellings or labels. `unlisted` may go from accept to reject, never back.',
  bounds: 'min and minLength may only rise; max and maxLength may only fall.',
  pattern: 'A pattern may be added where the parent has none, or restated unchanged; a changed pattern is refused because one pattern cannot be proved narrower than another.',
  classification: 'The classification may only move to a more restrictive class (public, identity, sensitive, restricted). personalData may never go from true to false.',
  retention: 'Retention may only shrink (an ISO 8601 duration no longer than the parent\'s); `indefinite` is the longest.',
  preferred: 'preferredRule may only move to a stricter rule (none, at-most-one, exactly-one-when-present).',
  fixed: 'unit, authority, sourceOfTruth, ordering, effectiveDating and an existing default never change.',
  protection: 'Protection may only strengthen (none, mask, encrypt, hash); unmaskedFor may only lose roles, a mask may not be removed or made partial, and encryption never becomes deterministic.',
  free: 'label, description and deprecated may change.',
  relationships: 'The target may narrow to a descendant of the parent\'s target; the count may only shrink; ownership never changes.',
  entity: 'businessKeys never change, lifecycle states may only shrink, holdsPersonalData and changesOverTime never go from true to false.',
})

const OVERRIDABLE = Object.freeze(['name', 'tightens', 'label', 'description', 'cardinality', 'minItems', 'maxItems', 'classification', 'personalData', 'allowedValues', 'unlisted', 'min', 'max', 'minLength', 'maxLength', 'pattern', 'default', 'retention', 'preferredRule', 'deprecated', 'protection'])
const SCALAR_KEY_TYPES = Object.freeze(['string', 'integer', 'code', 'email', 'date'])
const CONSTRAINT_KEYS = Object.freeze({
  string: ['minLength', 'maxLength', 'pattern'], text: ['minLength', 'maxLength'], email: [], number: ['min', 'max'], integer: ['min', 'max'],
  quantity: ['min', 'max'], date: ['min', 'max'], datetime: [], boolean: [], money: ['min', 'max'], code: ['allowedValues', 'unlisted'], composite: [],
})
const ALL_CONSTRAINT_KEYS = Object.freeze([...new Set(Object.values(CONSTRAINT_KEYS).flat())])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim() !== ''
const has = (object, key) => isObject(object) && Object.hasOwn(object, key)
const fold = (name) => String(name).normalize('NFKC').toLowerCase()
const rank = (classification) => CLASSIFICATIONS.indexOf(classification)

const MESSAGES = Object.freeze({
  required: 'A value is required.', not_object: 'A record is an object.', wrong_type: 'The value is not the type the dictionary declares.',
  not_a_list: 'A many-valued attribute holds a list.', too_few: 'The list has fewer items than allowed.', too_many: 'The list has more items than allowed.',
  too_short: 'The value is shorter than allowed.', too_long: 'The value is longer than allowed.', pattern: 'The value does not match the required form.',
  below_min: 'The value is below the allowed minimum.', above_max: 'The value is above the allowed maximum.', not_integer: 'The value must be a whole number.',
  bad_date: 'The value is not a calendar date.', bad_moment: 'The value is not a moment with a time zone.', bad_email: 'The value is not an email address.',
  unrecognised: 'The value is not in the code set.', not_allowed: 'The value is not one this attribute allows.', bad_money: 'The value is not an amount in minor units with a currency.',
  wrong_currency: 'The amount is not in the currency the attribute declares.', unknown_part: 'The value carries a part the composite does not define.',
  unknown_attribute: 'The record carries attributes the dictionary does not define.', period_inverted: 'A period ends before it starts.',
  too_many_preferred: 'More than one item is marked preferred.', no_preferred: 'Items are present but none is marked preferred.',
})
const reason = (path, code) => ({ path, code, message: MESSAGES[code] || code })
const problem = (code, path, message) => ({ code, path, message })

// ---- names ------------------------------------------------------------------------------------------------------

/** Why a name is not allowed, or null. A name is lower-case ASCII with digits and underscores, so case and Unicode tricks cannot collide. */
export const nameProblem = (name) => {
  if (typeof name !== 'string') return 'A name is text.'
  if (!NAME_PATTERN.test(name)) return 'A name starts with a lower-case letter and holds lower-case letters, digits and underscores, up to 64 characters.'
  if (RESERVED_NAMES.includes(name)) return 'That name means something on plain objects and is reserved.'
  return null
}
const prefixProblem = (name, kind, namespace) => {
  const customer = kind === 'institution' || kind === 'descendant'
  if (!customer) return name.startsWith(RESERVED_PREFIX) ? `Delivered names never start with ${RESERVED_PREFIX}; that prefix belongs to a college.` : null
  if (!isText(namespace) || !CUSTOMER_NAMESPACE.test(namespace)) return 'A college\'s names need its namespace (x_<college>_) set on the dictionary first.'
  return name.startsWith(namespace) ? null : `A college's names start with its namespace ${namespace}.`
}

// ---- retention and cardinality ----------------------------------------------------------------------------------

/** Days in a retention value: an ISO 8601 duration (P7Y, P18M, P30D, P1Y6M) or `indefinite`; null when it is neither. */
export const retentionDays = (value) => {
  if (value === 'indefinite') return Infinity
  const match = typeof value === 'string' ? /^P(?=\d)(?:(\d{1,3})Y)?(?:(\d{1,4})M)?(?:(\d{1,5})D)?$/.exec(value) : null
  if (!match) return null
  const [, years = 0, months = 0, days = 0] = match
  const total = Number(years) * 365 + Number(months) * 30 + Number(days)
  return total > 0 ? total : null
}

/** The counts an attribute allows, as an interval. */
export const countInterval = (attribute) => {
  if (attribute.cardinality === 'one') return { min: 1, max: 1 }
  if (attribute.cardinality === 'optional') return { min: 0, max: 1 }
  return { min: Number.isInteger(attribute.minItems) ? attribute.minItems : 0, max: Number.isInteger(attribute.maxItems) ? attribute.maxItems : Infinity }
}
export const isRequired = (attribute) => countInterval(attribute).min >= 1
export const isList = (attribute) => attribute.cardinality === 'many'

// ---- attribute validation ---------------------------------------------------------------------------------------

const compositeParts = (type) => (isObject(type) && Array.isArray(type.parts) ? type.parts : [])

/**
 * Structural problems with one attribute. `types` is a Map of composite types by id (used to check a composite
 * reference and the parts a period or preferred rule needs); `part` is true for a part of a composite, which is never a list.
 */
export const attributeProblems = (attribute, path, { types = null, part = false } = {}) => {
  const out = []
  const add = (code, message) => out.push(problem(code, path, message))
  if (!isObject(attribute)) return [problem('not_object', path, 'An attribute is an object.')]
  const bad = nameProblem(attribute.name)
  if (bad) add('bad_name', bad)
  if (!ATTRIBUTE_TYPES.includes(attribute.type)) add('bad_type', `type must be one of ${ATTRIBUTE_TYPES.join(', ')}.`)
  if (!CARDINALITIES.includes(attribute.cardinality)) add('bad_cardinality', `cardinality must be one of ${CARDINALITIES.join(', ')}.`)
  if (part && attribute.cardinality === 'many') add('part_is_list', 'A part of a composite holds one value, not a list.')
  if (!isText(attribute.description) || attribute.description.length > LIMITS.descriptionLength) add('bad_description', `A description is a sentence of up to ${LIMITS.descriptionLength} characters.`)
  if (attribute.label !== undefined && (!isText(attribute.label) || attribute.label.length > LIMITS.titleLength)) add('bad_label', 'A label is short text.')
  if (!CLASSIFICATIONS.includes(attribute.classification)) add('bad_classification', `classification must be one of ${CLASSIFICATIONS.join(', ')}.`)
  if (typeof attribute.personalData !== 'boolean') add('bad_personal_data', 'personalData is true or false.')
  else if (CLASSIFICATIONS.includes(attribute.classification)) {
    if (attribute.classification === 'public' && attribute.personalData) add('public_personal', 'A value that relates to a person cannot be public.')
    if ((attribute.classification === 'identity' || attribute.classification === 'sensitive') && !attribute.personalData) add('personal_flag', `A ${attribute.classification} value relates to a person, so personalData must be true.`)
  }
  for (const key of ['authority', 'sourceOfTruth']) if (attribute[key] !== undefined && !isText(attribute[key])) add(`bad_${key}`, `${key} is text.`)
  if (attribute.retention !== undefined && retentionDays(attribute.retention) === null) add('bad_retention', 'retention is an ISO 8601 duration such as P7Y, or indefinite.')
  if (attribute.deprecated !== undefined && typeof attribute.deprecated !== 'boolean') add('bad_deprecated', 'deprecated is true or false.')
  if (attribute.protection !== undefined) out.push(...protectionProblems(attribute, path))

  // Per-type requirements.
  const type = attribute.type
  const vocabulary = typeof attribute.vocabulary === 'string' ? resolveVocabulary(attribute.vocabulary) : null
  if (type === 'code') {
    if (!vocabulary) add('bad_vocabulary', 'A code attribute names a vocabulary in the registry.')
  } else if (attribute.vocabulary !== undefined) add('vocabulary_not_code', 'Only a code attribute has a vocabulary.')
  if (type === 'money' && !(typeof attribute.unit === 'string' && has(CURRENCIES, attribute.unit))) add('bad_unit', 'A money attribute names its currency (an ISO 4217 code the platform accepts).')
  if (type === 'quantity' && !isText(attribute.unit)) add('bad_unit', 'A quantity attribute names its unit.')
  if (type !== 'money' && type !== 'quantity' && attribute.unit !== undefined) add('unit_not_allowed', 'Only money and quantity attributes have a unit.')
  if (type === 'composite') {
    if (!isText(attribute.composite)) add('bad_composite', 'A composite attribute names its composite type.')
    else if (types && !types.has(attribute.composite)) add('unknown_composite', 'The composite type is not defined in the dictionary.')
  } else if (attribute.composite !== undefined) add('composite_not_composite', 'Only a composite attribute names a composite type.')

  // Constraints.
  const allowedKeys = CONSTRAINT_KEYS[type] || []
  for (const key of ALL_CONSTRAINT_KEYS) if (attribute[key] !== undefined && !allowedKeys.includes(key)) add('constraint_not_allowed', `${key} does not apply to type ${type}.`)
  for (const key of ['min', 'max']) {
    if (attribute[key] === undefined || !allowedKeys.includes(key)) continue
    if (type === 'date' ? !validateCalendarDate(attribute[key]).ok : !Number.isFinite(attribute[key])) add('bad_bound', `${key} is not a valid bound for type ${type}.`)
    else if ((type === 'integer' || type === 'money') && !Number.isSafeInteger(attribute[key])) add('bad_bound', `${key} must be a whole number for type ${type}.`)
  }
  if (attribute.min !== undefined && attribute.max !== undefined && allowedKeys.includes('min') && attribute.min > attribute.max) add('bad_bound', 'min is above max.')
  for (const key of ['minLength', 'maxLength']) if (attribute[key] !== undefined && allowedKeys.includes(key) && !(Number.isInteger(attribute[key]) && attribute[key] >= 0 && attribute[key] <= LIMITS.textLength)) add('bad_bound', `${key} is a whole number up to ${LIMITS.textLength}.`)
  if (attribute.minLength !== undefined && attribute.maxLength !== undefined && attribute.minLength > attribute.maxLength) add('bad_bound', 'minLength is above maxLength.')
  if (attribute.pattern !== undefined && allowedKeys.includes('pattern')) {
    if (typeof attribute.pattern !== 'string' || attribute.pattern.length > LIMITS.patternLength) add('bad_pattern', `A pattern is text of up to ${LIMITS.patternLength} characters.`)
    else if (unsafePattern(attribute.pattern)) add('unsafe_pattern', 'The pattern can take exponential time (a quantified group that holds a quantifier, or a back-reference); write it without nesting.')
    else { try { new RegExp(attribute.pattern, 'u') } catch { add('bad_pattern', 'The pattern is not a valid regular expression.') } }
  }
  if (attribute.allowedValues !== undefined && allowedKeys.includes('allowedValues')) {
    if (!Array.isArray(attribute.allowedValues) || attribute.allowedValues.length === 0 || new Set(attribute.allowedValues).size !== attribute.allowedValues.length) add('bad_allowed_values', 'allowedValues is a non-empty list with no repeats.')
    else if (vocabulary) {
      const ids = new Set(vocabulary.values.map((item) => item.id))
      if (attribute.allowedValues.some((item) => typeof item !== 'string' || !ids.has(item))) add('bad_allowed_values', 'allowedValues are value ids of the vocabulary (not labels or legacy spellings).')
    }
  }
  if (attribute.unlisted !== undefined && allowedKeys.includes('unlisted') && !UNLISTED_MODES.includes(attribute.unlisted)) add('bad_unlisted', `unlisted is one of ${UNLISTED_MODES.join(', ')}.`)

  // List rules.
  const list = attribute.cardinality === 'many'
  for (const key of ['minItems', 'maxItems']) {
    if (attribute[key] === undefined) continue
    if (!list) add('items_not_list', `${key} applies to a many-valued attribute.`)
    else if (!(Number.isInteger(attribute[key]) && attribute[key] >= 0 && attribute[key] <= LIMITS.items)) add('bad_items', `${key} is a whole number up to ${LIMITS.items}.`)
  }
  if (list && Number.isInteger(attribute.minItems) && Number.isInteger(attribute.maxItems) && attribute.minItems > attribute.maxItems) add('bad_items', 'minItems is above maxItems.')
  for (const key of ['ordering', 'preferredRule', 'effectiveDating']) if (attribute[key] !== undefined && !list) add('list_rule_not_list', `${key} applies to a many-valued attribute.`)
  if (attribute.ordering !== undefined && !ORDERINGS.includes(attribute.ordering)) add('bad_ordering', `ordering is one of ${ORDERINGS.join(', ')}.`)
  if (attribute.preferredRule !== undefined && !PREFERRED_RULES.includes(attribute.preferredRule)) add('bad_preferred_rule', `preferredRule is one of ${PREFERRED_RULES.join(', ')}.`)
  if (attribute.effectiveDating !== undefined && typeof attribute.effectiveDating !== 'boolean') add('bad_effective_dating', 'effectiveDating is true or false.')
  const needsParts = attribute.effectiveDating === true || (attribute.preferredRule && attribute.preferredRule !== 'none') || attribute.ordering === 'preferred-first' || attribute.ordering === 'newest-first'
  if (list && needsParts) {
    if (type !== 'composite') add('list_rule_needs_composite', 'Effective dating, a preferred rule and an ordering need a composite, which carries the period and preferred parts.')
    else if (types?.has(attribute.composite)) {
      const parts = new Map(compositeParts(types.get(attribute.composite)).map((item) => [item.name, item]))
      const want = (name, kind) => { if (parts.get(name)?.type !== kind) add('missing_part', `The composite needs a ${kind} part named ${name} for this rule.`) }
      if (attribute.effectiveDating === true) { want(PERIOD_PARTS.validFrom, 'date'); want(PERIOD_PARTS.validTo, 'date') }
      if (attribute.preferredRule && attribute.preferredRule !== 'none') want(PERIOD_PARTS.preferred, 'boolean')
      if (attribute.ordering === 'preferred-first') want(PERIOD_PARTS.preferred, 'boolean')
      if (attribute.ordering === 'newest-first') want(PERIOD_PARTS.validFrom, 'date')
    }
  }

  // A default must itself be a valid value.
  if (attribute.default !== undefined) {
    if (list || type === 'composite') add('bad_default', 'A default applies to a single scalar value.')
    else if (valueReasons({ ...attribute, cardinality: 'one', default: undefined }, attribute.default, types ?? new Map(), '', [], 0).length) add('bad_default', 'The default is not a valid value for the attribute.')
  }
  return out
}

// ---- value validation -------------------------------------------------------------------------------------------

const patterns = new Map()
/**
 * A pattern that can take exponential time on a crafted value: a group that contains a quantifier and is itself
 * quantified ((a+)+, (\w+\s?)*, (a|b*){2,}), or a back-reference. JavaScript cannot time-limit a match, so these are refused
 * when a pattern is defined and, as a second line, never run. Patterns are written by data stewards and reviewed (3.10.9).
 */
export const unsafePattern = (source) => typeof source !== 'string'
  || /\\[1-9]|\\k</.test(source)
  || /\((?:[^()\\]|\\.)*(?:[+*]|\{\d*,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d*,\d*\})/.test(source)
const patternFor = (source) => {
  if (!patterns.has(source)) {
    if (unsafePattern(source)) patterns.set(source, null)
    else { try { patterns.set(source, new RegExp(source, 'u')) } catch { patterns.set(source, null) } }
  }
  return patterns.get(source)
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Push the reasons one value is not valid for a single-valued attribute (cardinality is the caller's job). */
const valueReasons = (attribute, value, types, path, out, depth) => {
  const fail = (code) => out.push(reason(path, code))
  const type = attribute.type
  const lengthOk = (text, hard) => {
    if (Number.isInteger(attribute.minLength) && text.length < attribute.minLength) return fail('too_short'), false
    if (text.length > Math.min(Number.isInteger(attribute.maxLength) ? attribute.maxLength : hard, hard)) return fail('too_long'), false
    return true
  }
  const boundsOk = (number) => {
    if (typeof attribute.min === 'number' && number < attribute.min) return fail('below_min'), false
    if (typeof attribute.max === 'number' && number > attribute.max) return fail('above_max'), false
    return true
  }
  if (type === 'string' || type === 'text') {
    if (typeof value !== 'string') return fail('wrong_type'), out
    if (!lengthOk(value, type === 'text' ? LIMITS.textLength : LIMITS.stringLength)) return out
    if (type === 'string' && attribute.pattern && value.length <= LIMITS.patternInputLength) { const expression = patternFor(attribute.pattern); if (!expression || !expression.test(value)) fail('pattern') }
  } else if (type === 'email') {
    if (typeof value !== 'string') return fail('wrong_type'), out
    if (value.length > 254 || !EMAIL.test(value)) fail('bad_email')
  } else if (type === 'number' || type === 'quantity' || type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fail('wrong_type'), out
    if (type === 'integer' && !Number.isSafeInteger(value)) return fail('not_integer'), out
    boundsOk(value)
  } else if (type === 'boolean') {
    if (typeof value !== 'boolean') fail('wrong_type')
  } else if (type === 'date') {
    if (typeof value !== 'string') return fail('wrong_type'), out
    if (!validateCalendarDate(value).ok) return fail('bad_date'), out
    if (typeof attribute.min === 'string' && value < attribute.min) fail('below_min')
    if (typeof attribute.max === 'string' && value > attribute.max) fail('above_max')
  } else if (type === 'datetime') {
    if (typeof value !== 'string') return fail('wrong_type'), out
    if (!validateMoment(value).ok) fail('bad_moment')
  } else if (type === 'money') {
    if (!isObject(value) || !Number.isSafeInteger(value.minor) || typeof value.currency !== 'string' || !has(CURRENCIES, value.currency)) return fail('bad_money'), out
    if (attribute.unit && value.currency !== attribute.unit) return fail('wrong_currency'), out
    boundsOk(value.minor)
  } else if (type === 'code') {
    const result = normaliseValue(attribute.vocabulary, value)
    if (!result.ok) return fail(result.quarantine?.reason === 'not_text' || result.quarantine?.reason === 'empty' ? 'wrong_type' : 'unrecognised'), out
    if (result.id === null) { if (attribute.unlisted === 'reject' || attribute.allowedValues) fail('not_allowed') }
    else if (attribute.allowedValues && !attribute.allowedValues.includes(result.id)) fail('not_allowed')
  } else if (type === 'composite') {
    const composite = types.get(attribute.composite)
    if (!isObject(value) || !composite || depth >= LIMITS.compositeDepth) return fail('wrong_type'), out
    const names = new Set()
    for (const part of compositeParts(composite)) {
      names.add(part.name)
      const where = path ? `${path}.${part.name}` : part.name
      const present = has(value, part.name) && value[part.name] !== null && value[part.name] !== undefined
      if (!present) { if (part.cardinality === 'one' && part.default === undefined) out.push(reason(where, 'required')); continue }
      valueReasons(part, value[part.name], types, where, out, depth + 1)
    }
    if (Object.keys(value).some((key) => !names.has(key))) out.push(reason(path, 'unknown_part'))
  } else fail('wrong_type')
  return out
}

/** The reasons one value is invalid, as codes and fixed messages. */
export const checkValue = (attribute, value, types = new Map()) => valueReasons(attribute, value, types, '', [], 0)

// ---- tightening -------------------------------------------------------------------------------------------------

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Whether `child` (the keys a descendant restates) tightens `parent` (the inherited attribute) and nothing else.
 * @returns {{ code: string, message: string }[]} the violations; empty when the restatement is allowed
 */
export const checkTightening = (parent, child, { vocabularyOf = (id) => resolveVocabulary(id) } = {}) => {
  const out = []
  const refuse = (code, message) => out.push({ code, message })
  for (const key of Object.keys(child)) {
    if (!OVERRIDABLE.includes(key) && !sameValue(child[key], parent[key])) refuse('not_overridable', `${key} cannot change on an inherited attribute.`)
  }
  const merged = { ...parent, ...child }
  delete merged.tightens
  // Shape and count.
  if (isList(merged) !== isList(parent)) refuse('cardinality_shape', 'A single-valued attribute never becomes a list and a list never becomes single.')
  else {
    const before = countInterval(parent)
    const after = countInterval(merged)
    if (after.min < before.min) refuse('relaxed_required', 'The minimum count may only rise.')
    if (after.max > before.max) refuse('widened_count', 'The maximum count may only fall.')
  }
  // Classification and personal data.
  if (CLASSIFICATIONS.includes(merged.classification) && rank(merged.classification) < rank(parent.classification)) refuse('classification_lowered', 'The classification may only become more restrictive.')
  if (parent.personalData === true && merged.personalData !== true) refuse('personal_data_dropped', 'personalData never goes from true to false.')
  // Vocabulary.
  if (has(child, 'allowedValues') || has(child, 'unlisted')) {
    const vocabulary = vocabularyOf(parent.vocabulary)
    const universe = vocabulary ? vocabulary.values.map((item) => item.id) : []
    const parentAllowed = Array.isArray(parent.allowedValues) ? parent.allowedValues : universe
    if (has(child, 'allowedValues')) {
      if (!Array.isArray(child.allowedValues) || child.allowedValues.some((id) => typeof id !== 'string' || !parentAllowed.includes(id))) refuse('widened_values', 'allowedValues may only shrink to a subset of the parent\'s allowed value ids.')
    }
    if (has(child, 'unlisted') && parent.unlisted === 'reject' && child.unlisted !== 'reject') refuse('widened_unlisted', 'unlisted may go from accept to reject, never back.')
  }
  // Bounds.
  for (const key of ['min', 'minLength']) if (has(child, key) && has(parent, key) && compare(child[key], parent[key]) < 0) refuse('widened_bound', `${key} may only rise.`)
  for (const key of ['max', 'maxLength']) if (has(child, key) && has(parent, key) && compare(child[key], parent[key]) > 0) refuse('widened_bound', `${key} may only fall.`)
  if (has(child, 'pattern') && has(parent, 'pattern') && child.pattern !== parent.pattern) refuse('pattern_changed', 'A changed pattern is refused; a pattern may only be added or restated.')
  if (has(child, 'default') && has(parent, 'default') && !sameValue(child.default, parent.default)) refuse('default_changed', 'An existing default never changes.')
  // Retention and preferred rule.
  if (has(child, 'retention')) {
    const a = retentionDays(child.retention)
    const b = retentionDays(parent.retention)
    if (a === null) refuse('bad_retention', 'retention is an ISO 8601 duration or indefinite.')
    else if (parent.retention === undefined) refuse('retention_added_to_unset', 'The parent sets no retention to tighten; set it on the parent first.')
    else if (b !== null && a > b) refuse('widened_retention', 'Retention may only shrink.')
  }
  if (has(child, 'preferredRule') && PREFERRED_RULES.indexOf(child.preferredRule) < PREFERRED_RULES.indexOf(parent.preferredRule ?? 'none')) refuse('weakened_preferred_rule', 'preferredRule may only become stricter.')
  if (has(child, 'protection')) for (const item of protectionWeakening(parent.protection, child.protection)) refuse(item.code, `${item.message} A descendant never weakens an inherited protection.`)
  return out
}

// ---- indexing and resolution ------------------------------------------------------------------------------------

const asList = (value) => (Array.isArray(value) ? value : [])

/** Maps of the dictionary's types, entities and extensions by id, with a problem for every duplicate id. */
export const indexDictionary = (dictionary) => {
  const errors = []
  const types = new Map()
  const entities = new Map()
  const extensions = new Map()
  const extensionsByTarget = new Map()
  const into = (map, list, label) => {
    for (const item of asList(list)) {
      if (!isObject(item) || typeof item.id !== 'string') { errors.push(problem('bad_id', label, `A ${label} needs an id.`)); continue }
      if (map.has(item.id)) { errors.push(problem('duplicate_id', `${label}.${item.id}`, `${label} id ${item.id} appears more than once.`)); continue }
      map.set(item.id, item)
    }
  }
  into(types, dictionary?.types, 'type')
  into(entities, dictionary?.entities, 'entity')
  into(extensions, dictionary?.extensions, 'extension')
  for (const extension of [...extensions.values()].sort((a, b) => compare(a.id, b.id))) {
    if (!extensionsByTarget.has(extension.target)) extensionsByTarget.set(extension.target, [])
    extensionsByTarget.get(extension.target).push(extension)
  }
  return { types, entities, extensions, extensionsByTarget, errors }
}

const layerOf = (entity) => (entity.kind === 'delivered' ? 'delivered' : 'institution')

/** The ids of an entity and every entity it extends, root first; `error` names the problem when the chain is broken. */
export const inheritanceChain = (entities, entityId) => {
  const chain = []
  const seen = new Set()
  let cursor = entityId
  while (cursor !== undefined) {
    if (seen.has(cursor)) return { chain: [], error: problem('cycle', cursor, 'The inheritance chain loops back on itself.') }
    seen.add(cursor)
    const entity = entities.get(cursor)
    if (!entity) return { chain: [], error: problem(chain.length ? 'missing_parent' : 'unknown_entity', cursor, chain.length ? 'An entity extends an entity that is not in the dictionary.' : 'The entity is not in the dictionary.') }
    chain.unshift(entity)
    if (chain.length > LIMITS.depth) return { chain: [], error: problem('too_deep', entityId, `An inheritance chain is at most ${LIMITS.depth} entities deep.`) }
    cursor = entity.extends
  }
  return { chain }
}

const isDescendantOrSame = (entities, id, ancestor) => {
  const { chain, error } = inheritanceChain(entities, id)
  return !error && chain.some((item) => item.id === ancestor)
}

const collectTypes = (attributes, types, found = new Map()) => {
  for (const attribute of attributes) {
    if (attribute.type !== 'composite' || found.has(attribute.composite)) continue
    const composite = types.get(attribute.composite)
    if (!composite) continue
    found.set(composite.id, composite)
    collectTypes(compositeParts(composite), types, found)
  }
  return found
}

/**
 * The effective entity: inherited attributes first, then the entity's own, then its extensions, each with the layer
 * and entity it came from. Deterministic: the order of attributes follows declaration order up the chain, extensions
 * apply in id order, and nothing depends on the order entities were listed in the dictionary.
 * @returns {{ ok: boolean, errors: object[], entity: object | null }}
 */
export const resolveEntity = (dictionary, entityId) => {
  const index = indexDictionary(dictionary)
  const errors = [...index.errors]
  const { chain, error } = inheritanceChain(index.entities, entityId)
  if (error) return { ok: false, errors: [...errors, error], entity: null }
  const leaf = chain[chain.length - 1]
  const namespace = dictionary?.namespace
  const attributes = new Map()
  const relationships = new Map()
  const add = (error2) => errors.push(error2)

  for (let position = 0; position < chain.length; position += 1) {
    const entity = chain[position]
    const parent = chain[position - 1]
    if (parent) {
      if (entity.kind === 'delivered' && parent.kind !== 'delivered') add(problem('layer_inversion', entity.id, 'A delivered entity never extends a college\'s entity.'))
      if (parent.status === 'retired') add(problem('parent_retired', entity.id, 'An entity cannot extend a retired entity.'))
      if (parent.status === 'draft' && entity.status !== 'draft') add(problem('parent_draft', entity.id, 'Only a draft entity may extend a draft entity.'))
    }
    const origin = { layer: layerOf(entity), entity: entity.id }
    const addAttribute = (attribute, from) => {
      const key = fold(attribute.name)
      const inherited = attributes.get(key)
      if (attribute.tightens === true) {
        if (!inherited) { add(problem('tightens_nothing', `${entity.id}.${attribute.name}`, 'tightens is set but no inherited attribute has this name.')); return }
        for (const violation of checkTightening(inherited.attribute, attribute)) add(problem(violation.code, `${entity.id}.${attribute.name}`, violation.message))
        const merged = { ...inherited.attribute, ...attribute }
        delete merged.tightens
        attributes.set(key, { attribute: merged, origin: { ...inherited.origin, tightenedBy: [...(inherited.origin.tightenedBy || []), entity.id] } })
        return
      }
      if (inherited) { add(problem('name_collision', `${entity.id}.${attribute.name}`, 'The attribute name is already used by an inherited or earlier attribute; restate it with tightens: true to tighten it.')); return }
      attributes.set(key, { attribute: { ...attribute }, origin: { ...from } })
    }
    for (const attribute of asList(entity.attributes)) if (isObject(attribute)) addAttribute(attribute, origin)
    for (const extension of index.extensionsByTarget.get(entity.id) || []) {
      for (const attribute of asList(extension.attributes)) {
        if (!isObject(attribute)) continue
        if (attribute.tightens === true) { add(problem('extension_tightens', `${extension.id}.${attribute.name}`, 'An extension adds attributes; it does not tighten delivered ones.')); continue }
        addAttribute(attribute, { layer: 'institution', entity: entity.id, extension: extension.id })
      }
    }
    const addRelationship = (relationship, from) => {
      const key = fold(relationship.name)
      const inherited = relationships.get(key)
      if (relationship.tightens === true) {
        if (!inherited) { add(problem('tightens_nothing', `${entity.id}.${relationship.name}`, 'tightens is set but no inherited relationship has this name.')); return }
        const before = countInterval(inherited.relationship)
        const after = countInterval({ ...inherited.relationship, ...relationship })
        if (after.min < before.min || after.max > before.max) add(problem('widened_count', `${entity.id}.${relationship.name}`, 'The count of a relationship may only shrink.'))
        if (has(relationship, 'ownership') && relationship.ownership !== inherited.relationship.ownership) add(problem('ownership_changed', `${entity.id}.${relationship.name}`, 'Ownership never changes.'))
        if (has(relationship, 'to') && !isDescendantOrSame(index.entities, relationship.to, inherited.relationship.to)) add(problem('target_widened', `${entity.id}.${relationship.name}`, 'The target may only narrow to a descendant of the parent\'s target.'))
        const merged = { ...inherited.relationship, ...relationship }
        delete merged.tightens
        relationships.set(key, { relationship: merged, origin: inherited.origin })
        return
      }
      if (inherited) { add(problem('name_collision', `${entity.id}.${relationship.name}`, 'The relationship name is already used.')); return }
      relationships.set(key, { relationship: { ...relationship }, origin: from })
    }
    for (const relationship of asList(entity.relationships)) if (isObject(relationship)) addRelationship(relationship, origin)
    for (const extension of index.extensionsByTarget.get(entity.id) || []) {
      for (const relationship of asList(extension.relationships)) if (isObject(relationship)) addRelationship(relationship, { layer: 'institution', entity: entity.id, extension: extension.id })
    }
    if (attributes.size > LIMITS.attributes) add(problem('too_many_attributes', entity.id, `An entity has at most ${LIMITS.attributes} attributes.`))
    // A customer name added to a delivered entity must carry the namespace (checked here for extensions).
    for (const extension of index.extensionsByTarget.get(entity.id) || []) {
      for (const attribute of asList(extension.attributes)) {
        const why = isObject(attribute) && typeof attribute.name === 'string' ? prefixProblem(attribute.name, 'institution', namespace) : null
        if (why) add(problem('namespace', `${extension.id}.${attribute.name}`, why))
      }
    }
  }

  // Entity-level values come from the nearest entity that sets them; some may only tighten.
  const inheritedFrom = (key) => { for (let i = chain.length - 1; i >= 0; i -= 1) if (chain[i][key] !== undefined) return chain[i][key]; return undefined }
  for (let position = 1; position < chain.length; position += 1) {
    const entity = chain[position]
    const before = (key) => { for (let i = position - 1; i >= 0; i -= 1) if (chain[i][key] !== undefined) return chain[i][key]; return undefined }
    for (const key of ['holdsPersonalData', 'changesOverTime']) if (before(key) === true && entity[key] === false) add(problem('flag_dropped', entity.id, `${key} never goes from true to false.`))
    if (before('security')?.encryptionAtRest?.required === true && isObject(entity.security) && entity.security.encryptionAtRest?.required !== true) add(problem('at_rest_dropped', entity.id, 'A descendant keeps the encryption at rest it inherits.'))
    if (entity.businessKeys !== undefined && before('businessKeys') !== undefined && !sameValue(entity.businessKeys, before('businessKeys'))) add(problem('key_changed', entity.id, 'The business keys of an inherited entity never change.'))
    if (entity.lifecycle?.states && before('lifecycle')?.states && entity.lifecycle.states.some((state) => !before('lifecycle').states.includes(state))) add(problem('lifecycle_widened', entity.id, 'Lifecycle states may only shrink.'))
  }

  const attributeList = [...attributes.values()].map(({ attribute, origin }) => ({ ...attribute, origin }))
  const names = new Set(attributeList.map((attribute) => attribute.name))
  const businessKeys = inheritedFrom('businessKeys')
  if (!Array.isArray(businessKeys) || businessKeys.length === 0) {
    if (!leaf.abstract) add(problem('no_business_keys', leaf.id, 'A stored entity has business keys (an abstract entity may leave them to its descendants).'))
  } else {
    for (const key of businessKeys) {
      const attribute = attributeList.find((item) => item.name === key)
      if (!attribute) add(problem('bad_business_key', leaf.id, `The business key ${key} is not an attribute of the entity.`))
      else if (attribute.cardinality !== 'one' || !SCALAR_KEY_TYPES.includes(attribute.type)) add(problem('bad_business_key', leaf.id, `The business key ${key} must be a single required scalar attribute.`))
    }
  }
  const holdsPersonalData = inheritedFrom('holdsPersonalData')
  if (holdsPersonalData === false && attributeList.some((attribute) => attribute.personalData)) add(problem('personal_data_flag', leaf.id, 'An attribute relates to a person, so holdsPersonalData must be true.'))
  const usedTypes = collectTypes(attributeList, index.types)
  for (const attribute of attributeList) {
    const found = attributeProblems(attribute, `${(attribute.origin.tightenedBy || []).at(-1) ?? attribute.origin.entity}.${attribute.name}`, { types: index.types })
    for (const item of found) add(item)
    if (attribute.type === 'composite' && index.types.has(attribute.composite)) {
      const strictest = Math.max(-1, ...compositeParts(index.types.get(attribute.composite)).map((part) => rank(part.classification)))
      if (rank(attribute.classification) < strictest) add(problem('composite_classification', `${(attribute.origin.tightenedBy || []).at(-1) ?? attribute.origin.entity}.${attribute.name}`, 'A composite attribute is at least as restrictive as its most restrictive part.'))
    }
  }
  for (const [, { relationship }] of relationships) {
    if (!index.entities.has(relationship.to)) add(problem('unknown_relationship_target', `${leaf.id}.${relationship.name}`, 'A relationship points at an entity that is not in the dictionary.'))
    if (names.has(relationship.name)) add(problem('name_collision', `${leaf.id}.${relationship.name}`, 'A relationship and an attribute share a name.'))
  }
  if (errors.length) return { ok: false, errors, entity: null }

  const lifecycle = inheritedFrom('lifecycle')
  const resolved = {
    id: leaf.id, title: leaf.title, description: leaf.description, kind: leaf.kind, module: leaf.module, workspace: leaf.workspace, version: leaf.version, status: leaf.status,
    abstract: leaf.abstract === true, extends: leaf.extends ?? null,
    chain: chain.map((item) => ({ id: item.id, kind: item.kind, layer: layerOf(item), version: item.version })),
    owner: inheritedFrom('owner'), source: inheritedFrom('source'), supply: inheritedFrom('supply'), holdsPersonalData, changesOverTime: inheritedFrom('changesOverTime'),
    businessKeys: businessKeys ? [...businessKeys] : [], lifecycle: lifecycle ? { states: [...lifecycle.states] } : undefined,
    attributes: attributeList,
    relationships: [...relationships.values()].map(({ relationship, origin }) => ({ ...relationship, origin })),
    types: [...usedTypes.values()].sort((a, b) => compare(a.id, b.id)).map((item) => structuredClone(item)),
    // Physical layouts belong to the stored entity itself; a descendant is stored in its own table and file.
    ...(isObject(leaf.storage) ? { storage: structuredClone(leaf.storage) } : {}),
    ...(isObject(inheritedFrom('security')) ? { security: structuredClone(inheritedFrom('security')) } : {}),
  }
  return { ok: true, errors: [], entity: structuredClone(resolved) }
}

// ---- entity and dictionary validation ---------------------------------------------------------------------------

/** Structural problems with one entity definition (what is written, before inheritance is applied). */
export const validateEntityDefinition = (entity, { namespace = null, types = null } = {}) => {
  const out = []
  if (!isObject(entity)) return [problem('not_object', '', 'An entity is an object.')]
  const where = typeof entity.id === 'string' ? entity.id : '(unnamed entity)'
  const add = (code, message, path = where) => out.push(problem(code, path, message))
  const bad = nameProblem(entity.id)
  if (bad) add('bad_id', bad)
  if (!ENTITY_KINDS.includes(entity.kind)) add('bad_kind', `kind must be one of ${ENTITY_KINDS.join(', ')}.`)
  else {
    if (entity.kind === 'descendant' && !isText(entity.extends)) add('descendant_needs_parent', 'A descendant extends one entity.')
    if (entity.kind === 'institution' && entity.extends !== undefined) add('institution_extends', 'An institution entity extends nothing; a descendant extends an entity.')
    if (typeof entity.id === 'string' && !bad) { const why = prefixProblem(entity.id, entity.kind, namespace); if (why) add('namespace', why) }
  }
  if (entity.extends !== undefined && !(typeof entity.extends === 'string' && !nameProblem(entity.extends))) add('bad_extends', 'extends names one entity (an entity extends at most one).')
  if (entity.extends === entity.id && entity.extends !== undefined) add('cycle', 'An entity cannot extend itself.')
  for (const key of ['module', 'workspace']) if (!isText(entity[key])) add(`bad_${key}`, `${key} names the owning ${key}.`)
  if (!isText(entity.title) || entity.title.length > LIMITS.titleLength) add('bad_title', 'A title is short text.')
  if (!isText(entity.description) || entity.description.length > LIMITS.descriptionLength) add('bad_description', 'A description is a sentence.')
  if (!ENTITY_STATUSES.includes(entity.status)) add('bad_status', `status must be one of ${ENTITY_STATUSES.join(', ')}.`)
  if (!(Number.isInteger(entity.version) && entity.version >= 1)) add('bad_version', 'version is a whole number from 1.')
  if (entity.abstract !== undefined && typeof entity.abstract !== 'boolean') add('bad_abstract', 'abstract is true or false.')
  const standalone = entity.extends === undefined
  for (const [key, check] of [['owner', isText], ['source', isText], ['supply', (v) => SUPPLY_KINDS.includes(v)], ['holdsPersonalData', (v) => typeof v === 'boolean'], ['changesOverTime', (v) => typeof v === 'boolean']]) {
    if (entity[key] === undefined) { if (standalone) add(`missing_${key}`, `${key} is required (an entity that extends another may inherit it).`) } else if (!check(entity[key])) add(`bad_${key}`, `${key} is not valid.`)
  }
  if (entity.businessKeys !== undefined && !(Array.isArray(entity.businessKeys) && entity.businessKeys.length > 0 && entity.businessKeys.every((key) => typeof key === 'string' && !nameProblem(key)))) add('bad_business_keys', 'businessKeys is a list of attribute names.')
  if (entity.lifecycle !== undefined) {
    if (!isObject(entity.lifecycle) || !Array.isArray(entity.lifecycle.states) || entity.lifecycle.states.length === 0 || entity.lifecycle.states.some((state) => !has(LIFECYCLE_STATES, state))) add('bad_lifecycle', `lifecycle.states is a non-empty list of ${Object.keys(LIFECYCLE_STATES).join(', ')}.`)
  }
  if (!Array.isArray(entity.attributes)) add('bad_attributes', 'attributes is a list.')
  else {
    if (entity.attributes.length > LIMITS.attributes) add('too_many_attributes', `An entity has at most ${LIMITS.attributes} attributes.`)
    const seen = new Set()
    entity.attributes.forEach((attribute, index) => {
      const label = isObject(attribute) && typeof attribute.name === 'string' ? attribute.name : `#${index}`
      const path = `${where}.${label}`
      if (isObject(attribute) && typeof attribute.name === 'string') {
        if (seen.has(fold(attribute.name))) add('duplicate_name', 'An attribute name appears once.', path)
        seen.add(fold(attribute.name))
        if (attribute.tightens !== undefined && attribute.tightens !== true) add('bad_tightens', 'tightens is true when set.', path)
        if (attribute.tightens === true && entity.extends === undefined) add('tightens_without_parent', 'Only an entity that extends another can tighten an inherited attribute.', path)
        if (attribute.tightens === true) {
          for (const key of Object.keys(attribute)) if (!OVERRIDABLE.includes(key)) add('not_overridable', `${key} cannot change on an inherited attribute.`, path)
        } else {
          for (const found of attributeProblems(attribute, path, { types })) out.push(found)
          if (!nameProblem(attribute.name)) { const why = prefixProblem(attribute.name, entity.kind === 'delivered' ? 'delivered' : 'institution', namespace); if (why) add('namespace', why, path) }
        }
      } else out.push(...attributeProblems(attribute, path, { types }))
    })
  }
  if (entity.security !== undefined) out.push(...securityDefinitionProblems(entity))
  if (entity.storage !== undefined) {
    if (!isObject(entity.storage) || Object.keys(entity.storage).some((key) => !['csv', 'relational'].includes(key))) add('bad_storage', 'storage holds csv and relational layouts.')
    else {
      if (entity.abstract === true) add('abstract_storage', 'An abstract entity is never stored, so it has no storage layout.')
      for (const key of ['csv', 'relational']) if (entity.storage[key] !== undefined && !isObject(entity.storage[key])) add('bad_storage', `storage.${key} is an object.`)
      for (const key of ['csv', 'relational']) if (isObject(entity.storage[key]) && entity.storage[key].columns !== undefined && !(Array.isArray(entity.storage[key].columns) && entity.storage[key].columns.every((item) => isObject(item) && typeof item.attribute === 'string'))) add('bad_storage', `storage.${key}.columns lists { attribute, column } entries.`)
    }
  }
  if (entity.relationships !== undefined) {
    if (!Array.isArray(entity.relationships) || entity.relationships.length > LIMITS.relationships) add('bad_relationships', `relationships is a list of at most ${LIMITS.relationships}.`)
    else entity.relationships.forEach((relationship, index) => {
      const path = `${where}.${isObject(relationship) && typeof relationship.name === 'string' ? relationship.name : `#${index}`}`
      if (!isObject(relationship)) { add('bad_relationship', 'A relationship is an object.', path); return }
      if (nameProblem(relationship.name)) add('bad_name', nameProblem(relationship.name), path)
      if (relationship.tightens === true) return
      if (!isText(relationship.to)) add('bad_relationship', 'A relationship names the entity it points at.', path)
      if (!CARDINALITIES.includes(relationship.cardinality)) add('bad_cardinality', `cardinality must be one of ${CARDINALITIES.join(', ')}.`, path)
      if (relationship.keys !== undefined && !(Array.isArray(relationship.keys) && relationship.keys.length > 0 && relationship.keys.every((item) => isObject(item) && !nameProblem(item.attribute) && !nameProblem(item.targetAttribute)))) add('bad_relationship_keys', 'keys lists { attribute, targetAttribute } pairs.', path)
      if (!RELATIONSHIP_OWNERSHIP.includes(relationship.ownership)) add('bad_ownership', `ownership must be one of ${RELATIONSHIP_OWNERSHIP.join(', ')}.`, path)
      if (typeof relationship.name === 'string' && !nameProblem(relationship.name)) { const why = prefixProblem(relationship.name, entity.kind === 'delivered' ? 'delivered' : 'institution', namespace); if (why) add('namespace', why, path) }
    })
  }
  return out
}

/** Problems with a composite type definition. */
export const validateCompositeType = (type, { types = null } = {}) => {
  const out = []
  if (!isObject(type)) return [problem('not_object', '', 'A composite type is an object.')]
  const where = typeof type.id === 'string' ? type.id : '(unnamed type)'
  const bad = nameProblem(type.id)
  if (bad) out.push(problem('bad_id', where, bad))
  if (typeof type.id === 'string' && type.id.startsWith(RESERVED_PREFIX)) { /* a college's composite carries its namespace; checked by the dictionary */ }
  if (!isText(type.title) || !isText(type.description)) out.push(problem('bad_description', where, 'A composite type has a title and a description.'))
  if (!Array.isArray(type.parts) || type.parts.length === 0 || type.parts.length > LIMITS.parts) out.push(problem('bad_parts', where, `A composite type has 1 to ${LIMITS.parts} parts.`))
  else {
    const seen = new Set()
    for (const part of type.parts) {
      const path = `${where}.${isObject(part) && typeof part.name === 'string' ? part.name : '#'}`
      if (isObject(part) && typeof part.name === 'string') { if (seen.has(fold(part.name))) out.push(problem('duplicate_name', path, 'A part name appears once.')); seen.add(fold(part.name)) }
      out.push(...attributeProblems(part, path, { types, part: true }))
    }
  }
  return out
}

const compositeCycle = (types) => {
  const visiting = new Set()
  const done = new Set()
  const visit = (id, depth) => {
    if (visiting.has(id)) return id
    if (done.has(id) || !types.has(id)) return null
    if (depth > LIMITS.compositeDepth) return id
    visiting.add(id)
    for (const part of compositeParts(types.get(id))) if (part.type === 'composite') { const found = visit(part.composite, depth + 1); if (found) return found }
    visiting.delete(id)
    done.add(id)
    return null
  }
  for (const id of [...types.keys()].sort()) { const found = visit(id, 1); if (found) return found }
  return null
}

/**
 * The effective entity as the descriptor the entity design standard scores (3.9.1). A composite is one structured
 * value to the standard, so it is described as `text`. `envelope` lists the items the platform provides (all of them,
 * since the platform stores the envelope with every record: step 3.9.4).
 */
export const toEntityDesign = (resolved, { envelope = Object.keys(RECORD_ENVELOPE) } = {}) => ({
  id: resolved.id, owner: resolved.owner, source: resolved.source, supply: resolved.supply, businessKeys: resolved.businessKeys,
  holdsPersonalData: resolved.holdsPersonalData, changesOverTime: resolved.changesOverTime, ...(resolved.lifecycle ? { lifecycle: resolved.lifecycle } : {}), envelope,
  fields: resolved.attributes.map((attribute) => ({
    id: attribute.name, type: attribute.type === 'composite' ? 'text' : attribute.type, label: attribute.label, description: attribute.description,
    classification: attribute.classification, personalData: attribute.personalData, format: attribute.format, unit: attribute.unit, vocabulary: attribute.vocabulary,
    authority: attribute.authority, retention: attribute.retention, deprecated: attribute.deprecated,
  })),
})

/** The most restrictive PMO public privacy class across an entity's attributes (never wider than the standard allows). */
export const entityPrivacyClass = (resolved) => {
  const classes = resolved.attributes.map((attribute) => pmoClassCeiling(attribute.classification))
  if (!classes.length) return 'unknown'
  return classes.reduce((worst, item) => (PMO_PRIVACY_ORDER.indexOf(item) < PMO_PRIVACY_ORDER.indexOf(worst) ? item : worst))
}
export const attributePrivacyClass = (attribute) => pmoClassCeiling(attribute?.classification)

/**
 * Check a whole dictionary: names and ids, composite types (no cycles), extensions, every entity's resolution, and each
 * non-abstract resolved entity against the entity design standard.
 * @returns {{ ok: boolean, errors: object[], warnings: object[], entities: object[] }}
 */
export const validateDictionary = (dictionary, { envelope, roles = null, allPersonalData = false } = {}) => {
  const errors = []
  const warnings = []
  if (!isObject(dictionary)) return { ok: false, errors: [problem('not_object', '', 'A dictionary is an object.')], warnings, entities: [] }
  if (dictionary.namespace !== undefined && dictionary.namespace !== null && !CUSTOMER_NAMESPACE.test(dictionary.namespace)) errors.push(problem('bad_namespace', 'namespace', 'The namespace looks like x_<college>_ (lower case, up to 16 characters).'))
  const index = indexDictionary(dictionary)
  errors.push(...index.errors)
  for (const type of index.types.values()) {
    errors.push(...validateCompositeType(type, { types: index.types }))
    if (typeof type.id === 'string' && type.id.startsWith(RESERVED_PREFIX)) { const why = prefixProblem(type.id, 'institution', dictionary.namespace); if (why) errors.push(problem('namespace', type.id, why)) }
  }
  const cycle = compositeCycle(index.types)
  if (cycle) errors.push(problem('composite_cycle', cycle, 'Composite types nest no deeper than three levels and never contain themselves.'))
  for (const extension of index.extensions.values()) {
    const where = extension.id
    if (nameProblem(extension.id)) errors.push(problem('bad_id', where, nameProblem(extension.id)))
    else { const why = prefixProblem(extension.id, 'institution', dictionary.namespace); if (why) errors.push(problem('namespace', where, why)) }
    if (!index.entities.has(extension.target)) errors.push(problem('unknown_target', where, 'An extension targets an entity that is not in the dictionary.'))
    for (const attribute of asList(extension.attributes)) errors.push(...attributeProblems(attribute, `${where}.${isObject(attribute) ? attribute.name : '#'}`, { types: index.types }))
    for (const relationship of asList(extension.relationships)) {
      if (!isObject(relationship) || !isText(relationship.to) || !CARDINALITIES.includes(relationship.cardinality) || !RELATIONSHIP_OWNERSHIP.includes(relationship.ownership) || nameProblem(relationship.name)) errors.push(problem('bad_relationship', where, 'A relationship needs a name, a target, a cardinality and an ownership.'))
    }
  }
  for (const entity of index.entities.values()) errors.push(...validateEntityDefinition(entity, { namespace: dictionary.namespace, types: index.types }))
  const entities = []
  for (const id of [...index.entities.keys()].sort()) {
    const result = resolveEntity(dictionary, id)
    if (!result.ok) { errors.push(...result.errors.filter((item) => !index.errors.includes(item))); continue }
    entities.push(result.entity)
    const standard = validateEntityDesign(toEntityDesign(result.entity, envelope ? { envelope } : {}))
    // A field is reported once, at the entity that declares it (an inherited field was reported at its parent). An
    // abstract entity is never stored, so only its fields are held to the standard, not its envelope or declarations.
    const declaredHere = (item) => {
      const match = /\.fields\.([a-z][a-z0-9_]*)$/.exec(item.path || '')
      if (!match) return !result.entity.abstract
      const attribute = result.entity.attributes.find((candidate) => candidate.name === match[1])
      return attribute?.origin.entity === result.entity.id
    }
    // The standard suggests a vocabulary for any field; here it is only worth saying for a field that looks like a code.
    const worthSaying = (item) => item.item !== 'vocabulary' || expectsVocabulary((/\.fields\.([a-z][a-z0-9_]*)$/.exec(item.path || '') || [])[1] || '')
    for (const item of standard.errors) if (declaredHere(item)) errors.push(problem('standard', item.path, item.message))
    for (const item of standard.warnings) if (declaredHere(item) && worthSaying(item)) warnings.push(problem('standard', item.path, item.message))
  }
  // Security: protections, encryption at rest, key columns and unmask roles (step 3.10.16).
  for (const resolved of entities) {
    const found = securityProblems(resolved, { roles, require: resolved.status !== 'draft', allPersonalData })
    errors.push(...found.errors)
    warnings.push(...found.warnings)
  }
  // Physical layouts: every stored entity's CSV file and table are checked (step 3.10.15).
  for (const resolved of entities) {
    if (resolved.abstract) continue
    const storage = resolveStorage(dictionary, resolved.id)
    errors.push(...storage.problems)
    warnings.push(...storage.warnings)
  }
  // De-duplicate identical problems that several resolutions raise.
  const key = (item) => `${item.code}|${item.path}|${item.message}`
  const unique = (list) => [...new Map(list.map((item) => [key(item), item])).values()]
  const finalErrors = unique(errors)
  return { ok: finalErrors.length === 0, errors: finalErrors, warnings: unique(warnings), entities }
}

// ---- records ----------------------------------------------------------------------------------------------------

/**
 * Check a record against a resolved entity. Reasons carry the dictionary's own path (an attribute name and a list
 * position), a code and a fixed message; they never contain a value from the record, nor a key the record invented.
 * @returns {{ ok: boolean, reasons: { path: string, code: string, message: string }[] }}
 */
export const validateRecord = (entity, record) => {
  if (!isObject(entity) || !Array.isArray(entity.attributes)) throw new TypeError('validateRecord needs a resolved entity.')
  if (!isObject(record)) return { ok: false, reasons: [reason('', 'not_object')] }
  const types = new Map(asList(entity.types).map((item) => [item.id, item]))
  const reasons = []
  const names = new Set()
  for (const attribute of entity.attributes) {
    names.add(attribute.name)
    const path = attribute.name
    const present = has(record, attribute.name) && record[attribute.name] !== null && record[attribute.name] !== undefined
    const interval = countInterval(attribute)
    if (!present) { if (interval.min >= 1 && attribute.default === undefined) reasons.push(reason(path, 'required')); continue }
    const value = record[attribute.name]
    if (attribute.cardinality !== 'many') { valueReasons(attribute, value, types, path, reasons, 0); continue }
    if (!Array.isArray(value)) { reasons.push(reason(path, 'not_a_list')); continue }
    if (value.length < interval.min) reasons.push(reason(path, 'too_few'))
    if (value.length > Math.min(interval.max, LIMITS.items)) reasons.push(reason(path, 'too_many'))
    const element = { ...attribute, cardinality: 'one' }
    value.slice(0, LIMITS.items).forEach((item, position) => valueReasons(element, item, types, `${path}[${position}]`, reasons, 0))
    if (attribute.type === 'composite') {
      if (attribute.effectiveDating === true) {
        value.forEach((item, position) => {
          if (isObject(item) && typeof item[PERIOD_PARTS.validFrom] === 'string' && typeof item[PERIOD_PARTS.validTo] === 'string' && item[PERIOD_PARTS.validFrom] > item[PERIOD_PARTS.validTo]) reasons.push(reason(`${path}[${position}]`, 'period_inverted'))
        })
      }
      if (attribute.preferredRule && attribute.preferredRule !== 'none') {
        const preferred = value.filter((item) => isObject(item) && item[PERIOD_PARTS.preferred] === true).length
        if (preferred > 1) reasons.push(reason(path, 'too_many_preferred'))
        if (attribute.preferredRule === 'exactly-one-when-present' && value.length > 0 && preferred === 0) reasons.push(reason(path, 'no_preferred'))
      }
    }
  }
  const unknown = Object.keys(record).filter((key) => !names.has(key)).length
  if (unknown) reasons.push({ path: '', code: 'unknown_attribute', message: `${MESSAGES.unknown_attribute} (${unknown})` })
  return { ok: reasons.length === 0, reasons }
}

// ---- child entities ---------------------------------------------------------------------------------------------

/** The id of the child entity a many-valued attribute loads from: `<entity>_<attribute>` (person_addresses). */
export const childEntityId = (entityId, attributeName) => `${entityId}_${attributeName}`

/**
 * The child entity a many-valued attribute loads from: its parent's business keys, then one column per part of the
 * composite (or a single `value` column for a list of scalars), plus the list rules. The import generator (3.10.10)
 * turns this into a file template; this function only states the shape.
 */
export const describeChildEntity = (resolved, attributeName) => {
  const attribute = resolved.attributes.find((item) => item.name === attributeName)
  if (!attribute || attribute.cardinality !== 'many') throw new TypeError('A child entity describes a many-valued attribute.')
  const keys = resolved.businessKeys.map((key) => {
    const found = resolved.attributes.find((item) => item.name === key)
    return { name: key, type: found.type, parentKey: true }
  })
  const types = new Map(asList(resolved.types).map((item) => [item.id, item]))
  const columns = attribute.type === 'composite'
    ? compositeParts(types.get(attribute.composite)).map((part) => ({ name: part.name, type: part.type, required: part.cardinality === 'one', classification: part.classification, personalData: part.personalData, ...(part.protection ? { protection: part.protection } : {}) }))
    : [{ name: 'value', type: attribute.type, required: true, classification: attribute.classification, personalData: attribute.personalData }]
  return {
    id: childEntityId(resolved.id, attribute.name), parent: resolved.id, parentAttribute: attribute.name, parentKeys: keys, columns,
    rules: { minItems: countInterval(attribute).min, maxItems: Number.isFinite(countInterval(attribute).max) ? countInterval(attribute).max : null, effectiveDating: attribute.effectiveDating === true, preferredRule: attribute.preferredRule ?? 'none', ordering: attribute.ordering ?? 'none' },
    classification: attribute.classification, personalData: attribute.personalData,
  }
}

// ---- free-text masking rules derived from personal-data attributes (step 7.10.48) ---------------------------------------
//
// A personal-data string attribute with a pattern describes what its values look like, so the same description finds them
// in free text. The pattern is written to validate a whole value (anchored); here it is unanchored and matched whole-token.
// The rule carries the attribute's name, never a value. A pattern that is unsafe or invalid yields no rule and a problem.
const unanchored = (source) => source.replace(/^\^/, '').replace(/\$$/, '')

/** Rules for the personal-data string attributes that have a pattern. `exempt` maps a path to the reason it has no rule. */
export const maskingRulesFromAttributes = (attributes, { prefix = '', exempt = {} } = {}) => {
  const rules = []
  const problems = []
  for (const attribute of attributes || []) {
    if (!isObject(attribute) || attribute.personalData !== true || attribute.type !== 'string' || typeof attribute.pattern !== 'string') continue
    const path = `${prefix}${attribute.name}`
    if (Object.hasOwn(exempt, path)) continue
    const source = unanchored(attribute.pattern)
    if (!source || source.length > LIMITS.patternLength || unsafePattern(source)) { problems.push({ path, reason: 'unsafe_or_empty_pattern' }); continue }
    try { new RegExp(source, 'u') } catch { problems.push({ path, reason: 'invalid_pattern' }); continue }
    rules.push({ id: `attribute:${path}`, source, flags: 'u', placeholder: '[id]', bounded: true, description: `Values of ${path}.` })
  }
  return { rules, problems }
}

/** Masking rules for every personal-data pattern attribute a dictionary describes, whichever entity or type holds it. */
export const maskingRulesFromDictionary = (dictionary) => {
  const index = indexDictionary(dictionary)
  const rules = []
  const problems = []
  const seen = new Set()
  const take = (result) => { for (const rule of result.rules) if (!seen.has(rule.source)) { seen.add(rule.source); rules.push(rule) } problems.push(...result.problems) }
  for (const entity of index.entities.values()) {
    const resolved = resolveEntity(dictionary, entity.id)
    if (resolved.ok) take(maskingRulesFromAttributes(resolved.entity.attributes, { prefix: `${entity.id}.` }))
  }
  for (const type of Array.isArray(dictionary?.types) ? dictionary.types : []) take(maskingRulesFromAttributes(type.parts, { prefix: `${type.id}.` }))
  return { rules, problems }
}

// ---- change classification --------------------------------------------------------------------------------------

export const CHANGE_LEVELS = Object.freeze(['none', 'additive', 'breaking', 'refused'])

const compareAttributes = (before, after, actor, path, reasons) => {
  const note = (level, code, message) => reasons.push({ level, code, path, message })
  const loosened = (code, message) => note(actor === 'institution' ? 'refused' : 'breaking', code, message)
  if (before.type !== after.type || before.composite !== after.composite) note('refused', 'retyped', 'The type of an attribute never changes.')
  if (isList(before) !== isList(after)) note('refused', 'cardinality_shape', 'A single-valued attribute never becomes a list, or the reverse.')
  else {
    const a = countInterval(before)
    const b = countInterval(after)
    if (b.min > a.min) note('breaking', 'required_tightened', 'The minimum count rose.')
    if (b.max < a.max) note('breaking', 'count_tightened', 'The maximum count fell.')
    if (b.min < a.min) loosened('required_relaxed', 'The minimum count fell.')
    if (b.max > a.max) loosened('count_widened', 'The maximum count rose.')
  }
  if (before.vocabulary !== after.vocabulary) note('refused', 'vocabulary_changed', 'The vocabulary of an attribute never changes.')
  if (before.unit !== after.unit) note('refused', 'unit_changed', 'The unit of an attribute never changes.')
  if (before.authority !== after.authority) note('refused', 'authority_changed', 'The authority for a value never changes in a version change.')
  if (before.sourceOfTruth !== after.sourceOfTruth) note('refused', 'source_changed', 'The source of truth for a value never changes in a version change.')
  if (rank(after.classification) < rank(before.classification)) note('refused', 'classification_lowered', 'A classification is never lowered.')
  else if (rank(after.classification) > rank(before.classification)) note('breaking', 'classification_raised', 'A classification was raised; readers may lose access.')
  if (before.personalData === true && after.personalData !== true) note('refused', 'personal_data_dropped', 'personalData never goes from true to false.')
  else if (before.personalData !== true && after.personalData === true) note('breaking', 'personal_data_added', 'The attribute now relates to a person.')
  const universe = (item) => (Array.isArray(item.allowedValues) ? item.allowedValues : null)
  const av = universe(before)
  const aa = universe(after)
  if (av && aa) {
    if (aa.some((id) => !av.includes(id))) loosened('values_widened', 'allowedValues gained a value.')
    if (av.some((id) => !aa.includes(id))) note('breaking', 'values_narrowed', 'allowedValues lost a value.')
  } else if (!av && aa) note('breaking', 'values_narrowed', 'allowedValues now limits the vocabulary.')
  else if (av && !aa) loosened('values_widened', 'allowedValues no longer limits the vocabulary.')
  if ((before.unlisted ?? 'accept') !== (after.unlisted ?? 'accept')) { if (after.unlisted === 'reject') note('breaking', 'unlisted_tightened', 'Unlisted values are now rejected.'); else loosened('unlisted_widened', 'Unlisted values are now accepted.') }
  for (const key of ['min', 'minLength']) {
    if (before[key] === after[key]) continue
    if (after[key] === undefined || (before[key] !== undefined && compare(after[key], before[key]) < 0)) loosened('bound_widened', `${key} is lower or removed.`)
    else note('breaking', 'bound_tightened', `${key} is higher or added.`)
  }
  for (const key of ['max', 'maxLength']) {
    if (before[key] === after[key]) continue
    if (after[key] === undefined || (before[key] !== undefined && compare(after[key], before[key]) > 0)) loosened('bound_widened', `${key} is higher or removed.`)
    else note('breaking', 'bound_tightened', `${key} is lower or added.`)
  }
  if (before.pattern !== after.pattern) { if (before.pattern === undefined) note('breaking', 'pattern_added', 'A pattern was added.'); else loosened('pattern_changed', 'A pattern was changed or removed.') }
  if (!sameValue(before.default, after.default)) note('breaking', 'default_changed', 'The default changed.')
  const ra = retentionDays(before.retention)
  const rb = retentionDays(after.retention)
  if (ra !== rb) { if (rb !== null && (ra === null || rb < ra)) note('breaking', 'retention_shortened', 'Retention became shorter.'); else loosened('retention_widened', 'Retention became longer or was removed.') }
  const pa = PREFERRED_RULES.indexOf(before.preferredRule ?? 'none')
  const pb = PREFERRED_RULES.indexOf(after.preferredRule ?? 'none')
  if (pb > pa) note('breaking', 'preferred_rule_tightened', 'The preferred rule became stricter.')
  else if (pb < pa) loosened('preferred_rule_weakened', 'The preferred rule became weaker.')
  for (const item of classifyProtectionChange(before.protection, after.protection).reasons) note(item.level, item.code, item.message)
  if ((before.effectiveDating === true) !== (after.effectiveDating === true)) note('refused', 'effective_dating_changed', 'Effective dating never switches on or off.')
  if ((before.ordering ?? 'none') !== (after.ordering ?? 'none')) note('breaking', 'ordering_changed', 'The ordering of a list changed.')
}

/**
 * Whether a change to an entity definition is `additive`, `breaking` or `refused` (or `none` when nothing differs).
 * `actor` is `institution` (a college changing its own or a delivered entity, which may never widen) or `upstream` (a
 * new delivered release, where widening is breaking rather than refused).
 *
 *   refused   removing or retyping an attribute, changing its shape, vocabulary, unit, authority or key, lowering a
 *             classification, dropping personalData, widening a constraint (institution), changing id, kind or parent
 *   breaking  a new required attribute with no default, a tightened constraint or count, a raised classification,
 *             removed lifecycle states, a retired entity: stored data or readers may stop working
 *   additive  a new optional attribute or relationship, a new lifecycle state use, a deprecation, a description change
 * @returns {{ level: 'none'|'additive'|'breaking'|'refused', reasons: { level: string, code: string, path: string, message: string }[] }}
 */
export const classifyChange = (before, after, { actor = 'institution' } = {}) => {
  const reasons = []
  const note = (level, code, path, message) => reasons.push({ level, code, path, message })
  if (!isObject(before) || !isObject(after)) return { level: 'refused', reasons: [{ level: 'refused', code: 'not_object', path: '', message: 'Both versions are entity definitions.' }] }
  const where = String(after.id ?? before.id)
  for (const key of ['id', 'kind', 'extends']) if (before[key] !== after[key]) note('refused', `${key}_changed`, where, `The ${key} of an entity never changes.`)
  if (before.module !== after.module) note('refused', 'module_changed', where, 'The owning module never changes.')
  if (!sameValue(before.businessKeys, after.businessKeys)) note('refused', 'key_changed', where, 'The business keys of an entity never change.')
  for (const key of ['holdsPersonalData', 'changesOverTime']) if (before[key] === true && after[key] !== true) note('refused', 'flag_dropped', where, `${key} never goes from true to false.`)
  const states = (entity) => entity.lifecycle?.states
  if (states(before) && states(after)) {
    if (states(after).some((state) => !states(before).includes(state))) note(actor === 'institution' ? 'refused' : 'breaking', 'lifecycle_widened', where, 'A lifecycle state was added.')
    if (states(before).some((state) => !states(after).includes(state))) note('breaking', 'lifecycle_narrowed', where, 'A lifecycle state was removed.')
  }
  if (before.status !== after.status) note(after.status === 'retired' ? 'breaking' : 'additive', 'status_changed', where, `The status moved from ${before.status} to ${after.status}.`)
  if (before.title !== after.title || before.description !== after.description) note('additive', 'text_changed', where, 'The title or description changed.')
  compareSecurity(before, after, where, note)

  const map = (entity) => new Map(asList(entity.attributes).filter((item) => isObject(item) && typeof item.name === 'string').map((item) => [item.name, item]))
  const old = map(before)
  const next = map(after)
  for (const [name, attribute] of old) {
    if (!next.has(name)) note('refused', 'attribute_removed', `${where}.${name}`, 'An attribute is never removed; deprecate it.')
    else compareAttributes(attribute, next.get(name), actor, `${where}.${name}`, reasons)
  }
  for (const [name, attribute] of next) {
    if (old.has(name)) continue
    if (isRequired(attribute) && attribute.default === undefined) note('breaking', 'required_added', `${where}.${name}`, 'A new required attribute with no default breaks existing records.')
    else note('additive', 'attribute_added', `${where}.${name}`, 'A new attribute.')
  }
  for (const [name, attribute] of next) if (old.get(name)?.deprecated !== true && attribute.deprecated === true && old.has(name)) note('additive', 'deprecated', `${where}.${name}`, 'The attribute was deprecated.')

  const relMap = (entity) => new Map(asList(entity.relationships).filter((item) => isObject(item) && typeof item.name === 'string').map((item) => [item.name, item]))
  const oldRel = relMap(before)
  const nextRel = relMap(after)
  for (const [name, relationship] of oldRel) {
    const found = nextRel.get(name)
    if (!found) { note('refused', 'relationship_removed', `${where}.${name}`, 'A relationship is never removed.'); continue }
    if (relationship.to !== found.to) note('refused', 'target_changed', `${where}.${name}`, 'The target of a relationship never changes.')
    if (relationship.ownership !== found.ownership) note('refused', 'ownership_changed', `${where}.${name}`, 'Ownership never changes.')
    const a = countInterval(relationship)
    const b = countInterval(found)
    if (b.min > a.min || b.max < a.max) note('breaking', 'relationship_tightened', `${where}.${name}`, 'The count of a relationship narrowed.')
    if (b.min < a.min || b.max > a.max) note(actor === 'institution' ? 'refused' : 'breaking', 'relationship_widened', `${where}.${name}`, 'The count of a relationship widened.')
  }
  for (const [name, relationship] of nextRel) if (!oldRel.has(name)) note(relationship.cardinality === 'one' ? 'breaking' : 'additive', 'relationship_added', `${where}.${name}`, 'A new relationship.')

  const order = { additive: 1, breaking: 2, refused: 3 }
  const level = reasons.reduce((worst, item) => ((order[item.level] || 0) > (order[worst] || 0) ? item.level : worst), 'none')
  return { level, reasons }
}

/**
 * Whether a change to a composite type is additive, breaking or refused. A type is shared by every attribute that uses
 * it, so removing or retyping a part, lowering a part's classification or widening a constraint is refused for a
 * college, a new required part with no default is breaking, and a new optional part is additive.
 * @returns {{ level: 'none'|'additive'|'breaking'|'refused', reasons: object[] }}
 */
export const classifyTypeChange = (before, after, { actor = 'institution' } = {}) => {
  const reasons = []
  if (!isObject(before) || !isObject(after)) return { level: 'refused', reasons: [{ level: 'refused', code: 'not_object', path: '', message: 'Both versions are composite types.' }] }
  const where = String(after.id ?? before.id)
  if (before.id !== after.id) reasons.push({ level: 'refused', code: 'id_changed', path: where, message: 'The id of a composite type never changes.' })
  const map = (type) => new Map(compositeParts(type).filter((item) => isObject(item) && typeof item.name === 'string').map((item) => [item.name, item]))
  const old = map(before)
  const next = map(after)
  for (const [name, item] of old) {
    if (!next.has(name)) reasons.push({ level: 'refused', code: 'part_removed', path: `${where}.${name}`, message: 'A part is never removed.' })
    else compareAttributes(item, next.get(name), actor, `${where}.${name}`, reasons)
  }
  for (const [name, item] of next) {
    if (old.has(name)) continue
    if (isRequired(item) && item.default === undefined) reasons.push({ level: 'breaking', code: 'required_part_added', path: `${where}.${name}`, message: 'A new required part with no default breaks existing values.' })
    else reasons.push({ level: 'additive', code: 'part_added', path: `${where}.${name}`, message: 'A new part.' })
  }
  const order = { additive: 1, breaking: 2, refused: 3 }
  const level = reasons.reduce((worst, item) => ((order[item.level] || 0) > (order[worst] || 0) ? item.level : worst), 'none')
  return { level, reasons }
}

// ---- physical storage: CSV layouts and relational tables (step 3.10.15) ------------------------------------------
//
// An entity is described logically above; here it is given the two physical forms it takes: the CSV file a college sends
// and the relational table it lands in. Both are DERIVED from the logical model (a column per scalar attribute, named
// like the attribute; a column per part of a single composite, named `<attribute>_<part>`; a child file and child table
// per many-valued attribute, keyed by the parent's business keys; the primary key from the business keys; a foreign key
// per relationship whose keys are known). An entity may OVERRIDE any of it in `storage`:
//
//   storage: {
//     csv: { fileName, dialect: { delimiter, quote, encoding, header, lineEnding }, columns: [{ attribute, part?, column, format? }] },
//     relational: { schema, table, columns: [{ attribute, part?, column?, sqlType?, nullable?, default? }], uniqueKeys: [[column]], indexes: [{ name, columns }] },
//   }
//
// csv.columns, when given, is the whole ordered list; relational.columns entries change the derived column they name.
// A relationship states its key columns with `keys: [{ attribute, targetAttribute }]`; without them the key is taken
// when the entity carries attributes named like the target's business keys, and otherwise no foreign key is made (a
// warning). Abstract entities are never stored and have no layout. The record envelope (internal id, version, load,
// effective dates) is added by the records store and is not part of these layouts.

export const STORAGE_VERSION = '2026-12-02.dictionary-storage.v1'
export const DEFAULT_SCHEMA = 'highered'
export const DEFAULT_CSV_DIALECT = Object.freeze({ delimiter: ',', quote: '"', encoding: 'utf-8', header: true, lineEnding: '\n' })
const CSV_ENCODINGS = Object.freeze(['utf-8'])
const LINE_ENDINGS = Object.freeze(['\n', '\r\n'])
const SQL_IDENTIFIER_LIMIT = 63

/** How a value of each attribute type is written in a CSV cell. */
export const CSV_FORMATS = Object.freeze({
  string: 'text', text: 'text', email: 'email address', code: 'vocabulary id', boolean: 'true or false', integer: 'whole number', number: 'decimal number',
  quantity: 'decimal number in the attribute unit', money: 'decimal amount in the attribute currency', date: 'YYYY-MM-DD', datetime: 'ISO 8601 date and time with offset',
})

/** The PostgreSQL type each attribute type is stored as by default, and the types an override may choose instead. */
export const SQL_TYPES = Object.freeze({
  string: { default: 'text', allowed: [/^text$/, /^varchar\(\d{1,5}\)$/] },
  text: { default: 'text', allowed: [/^text$/] },
  email: { default: 'text', allowed: [/^text$/, /^varchar\(\d{1,5}\)$/] },
  code: { default: 'text', allowed: [/^text$/, /^varchar\(\d{1,5}\)$/] },
  boolean: { default: 'boolean', allowed: [/^boolean$/] },
  integer: { default: 'bigint', allowed: [/^(smallint|integer|bigint)$/] },
  number: { default: 'numeric', allowed: [/^numeric(\(\d{1,2},\d{1,2}\))?$/, /^double precision$/] },
  quantity: { default: 'numeric', allowed: [/^numeric(\(\d{1,2},\d{1,2}\))?$/] },
  money: { default: 'numeric(19,4)', allowed: [/^numeric\(\d{1,2},\d{1,2}\)$/, /^bigint$/] },
  date: { default: 'date', allowed: [/^date$/] },
  datetime: { default: 'timestamptz', allowed: [/^timestamptz$/] },
})
export const sqlTypeFits = (attributeType, sqlType, protection) => (storesBytes(protection) ? sqlType === 'bytea' : Boolean(SQL_TYPES[attributeType]?.allowed.some((pattern) => pattern.test(String(sqlType)))))
const defaultSqlType = (attribute) => (storesBytes(attribute.protection) ? 'bytea' : attribute.type === 'string' && Number.isInteger(attribute.maxLength) && attribute.maxLength > 0 ? `varchar(${attribute.maxLength})` : SQL_TYPES[attribute.type]?.default ?? 'text')

const slot = (item) => (item.part ? `${item.attribute}.${item.part}` : item.attribute)

/** The scalar values an entity row carries (one per scalar attribute or single-composite part) and its list attributes. */
const rowShape = (resolved) => {
  const types = new Map(asList(resolved.types).map((item) => [item.id, item]))
  const values = []
  const lists = []
  for (const attribute of resolved.attributes) {
    if (attribute.cardinality === 'many') { lists.push(attribute); continue }
    if (attribute.type === 'composite') {
      for (const part of compositeParts(types.get(attribute.composite))) {
        const protection = part.protection ?? attribute.protection
        values.push({ attribute: attribute.name, part: part.name, name: `${attribute.name}_${part.name}`, type: part.type, required: isRequired(attribute) && part.cardinality === 'one', maxLength: part.maxLength, ...(protection ? { protection } : {}) })
      }
    } else values.push({ attribute: attribute.name, name: attribute.name, type: attribute.type, required: isRequired(attribute), maxLength: attribute.maxLength, ...(attribute.protection ? { protection: attribute.protection } : {}) })
  }
  return { values, lists }
}

/** The foreign keys of a resolved entity: [{ relationship, target, pairs: [{ attribute, targetAttribute }] }] and the relationships without keys. */
const relationshipKeys = (dictionary, resolved) => {
  const keyed = []
  const unkeyed = []
  for (const relationship of resolved.relationships) {
    if (relationship.cardinality === 'many') continue
    let pairs = Array.isArray(relationship.keys) ? relationship.keys.map((item) => ({ attribute: item.attribute, targetAttribute: item.targetAttribute })) : null
    if (!pairs) {
      const target = resolveEntity(dictionary, relationship.to)
      const targetKeys = target.ok ? target.entity.businessKeys : []
      const names = new Set(resolved.attributes.map((item) => item.name))
      pairs = targetKeys.length && targetKeys.every((key) => names.has(key)) ? targetKeys.map((key) => ({ attribute: key, targetAttribute: key })) : null
    }
    if (pairs) keyed.push({ relationship: relationship.name, target: relationship.to, pairs })
    else unkeyed.push(relationship.name)
  }
  return { keyed, unkeyed }
}

const keyColumns = (resolved) => resolved.businessKeys.map((key) => ({ attribute: key, type: resolved.attributes.find((item) => item.name === key)?.type ?? 'string' }))

/** The CSV layout of a resolved entity: derived, then overridden by `storage.csv`. */
export const csvLayout = (resolved, storage = resolved.storage) => {
  const { values, lists } = rowShape(resolved)
  const declared = isObject(storage?.csv) ? storage.csv : {}
  const derived = values.map((item) => ({ attribute: item.attribute, ...(item.part ? { part: item.part } : {}), column: item.name, type: item.type, required: item.required, format: CSV_FORMATS[item.type] }))
  const byslot = new Map(derived.map((item) => [slot(item), item]))
  const columns = Array.isArray(declared.columns)
    ? declared.columns.map((item) => ({ ...(byslot.get(slot(item)) ?? { type: null, required: false, format: null }), ...item }))
    : derived
  const parentKeys = keyColumns(resolved).map((key) => ({ attribute: key.attribute, column: key.attribute, type: key.type, required: true, format: CSV_FORMATS[key.type], parentKey: true }))
  const children = lists.map((attribute) => {
    const child = describeChildEntity(resolved, attribute.name)
    return {
      attribute: attribute.name, fileName: `${child.id}.csv`,
      columns: [...parentKeys, ...child.columns.map((item) => ({ attribute: attribute.name, ...(attribute.type === 'composite' ? { part: item.name } : {}), column: item.name, type: item.type, required: item.required, format: CSV_FORMATS[item.type] }))],
    }
  })
  return { entity: resolved.id, fileName: declared.fileName ?? `${resolved.id}.csv`, dialect: { ...DEFAULT_CSV_DIALECT, ...(isObject(declared.dialect) ? declared.dialect : {}) }, columns, children }
}

/** The relational layout of a resolved entity: derived, then overridden by `storage.relational`. */
export const relationalLayout = (dictionary, resolved, storage = resolved.storage) => {
  const { values, lists } = rowShape(resolved)
  const declared = isObject(storage?.relational) ? storage.relational : {}
  const overrides = new Map(asList(declared.columns).filter(isObject).map((item) => [slot(item), item]))
  const columns = values.map((item) => {
    const change = overrides.get(slot(item)) ?? {}
    return {
      attribute: item.attribute, ...(item.part ? { part: item.part } : {}), column: change.column ?? item.name, type: item.type,
      sqlType: change.sqlType ?? defaultSqlType(item), nullable: change.nullable ?? !item.required, ...(change.default !== undefined ? { default: change.default } : {}),
      ...(protectionKind(item.protection) !== 'none' ? { protection: protectionKind(item.protection) } : {}),
    }
  })
  const columnOf = (attribute) => columns.find((item) => item.attribute === attribute && !item.part)?.column ?? attribute
  const table = declared.table ?? resolved.id
  const schema = declared.schema ?? DEFAULT_SCHEMA
  const { keyed, unkeyed } = relationshipKeys(dictionary, resolved)
  const foreignKeys = keyed.map((item) => {
    const target = resolveEntity(dictionary, item.target)
    const targetLayout = target.ok ? { schema: target.entity.storage?.relational?.schema ?? DEFAULT_SCHEMA, table: target.entity.storage?.relational?.table ?? target.entity.id } : { schema: DEFAULT_SCHEMA, table: item.target }
    const targetColumn = (name) => (target.ok ? asList(target.entity.storage?.relational?.columns).find((c) => c.attribute === name && !c.part)?.column : null) ?? name
    return { name: `${table}_${item.relationship}_fk`.slice(0, SQL_IDENTIFIER_LIMIT), relationship: item.relationship, columns: item.pairs.map((pair) => columnOf(pair.attribute)), references: { ...targetLayout, entity: item.target, columns: item.pairs.map((pair) => targetColumn(pair.targetAttribute)) } }
  })
  const primaryKey = resolved.businessKeys.map(columnOf)
  const parentKeyColumns = keyColumns(resolved).map((key) => {
    const own = columns.find((item) => item.attribute === key.attribute && !item.part)
    return { attribute: key.attribute, column: own?.column ?? key.attribute, type: key.type, sqlType: own?.sqlType ?? defaultSqlType(key), nullable: false, parentKey: true }
  })
  const children = lists.map((attribute) => {
    const child = describeChildEntity(resolved, attribute.name)
    const childTable = `${table}_${attribute.name}`.slice(0, SQL_IDENTIFIER_LIMIT)
    return {
      attribute: attribute.name, schema, table: childTable,
      columns: [...parentKeyColumns, { attribute: attribute.name, column: 'ordinal', type: 'integer', sqlType: 'integer', nullable: false, ordinal: true },
        ...child.columns.map((item) => {
          const protection = item.protection ?? attribute.protection
          return { attribute: attribute.name, ...(attribute.type === 'composite' ? { part: item.name } : {}), column: item.name, type: item.type, sqlType: defaultSqlType({ ...item, protection }), nullable: !item.required, ...(protectionKind(protection) !== 'none' ? { protection: protectionKind(protection) } : {}) }
        })],
      primaryKey: [...parentKeyColumns.map((item) => item.column), 'ordinal'],
      foreignKeys: [{ name: `${childTable}_parent_fk`.slice(0, SQL_IDENTIFIER_LIMIT), columns: parentKeyColumns.map((item) => item.column), references: { schema, table, entity: resolved.id, columns: primaryKey }, onDelete: 'cascade' }],
    }
  })
  const indexes = [...foreignKeys.map((item) => ({ name: `${table}_${item.relationship}_idx`.slice(0, SQL_IDENTIFIER_LIMIT), columns: item.columns })), ...asList(declared.indexes)]
  return { entity: resolved.id, schema, table, columns, primaryKey, uniqueKeys: asList(declared.uniqueKeys), foreignKeys, indexes, children, unkeyedRelationships: unkeyed }
}

const identifierProblem = (name) => (typeof name !== 'string' || !NAME_PATTERN.test(name) || name.length > SQL_IDENTIFIER_LIMIT ? 'is not a lower-case name of up to 63 characters' : null)

/** Problems with an entity's two layouts. `tables` maps entity id to its relational layout, for foreign-key checks. */
export const storageProblems = (resolved, { csv, relational, tables = new Map(), namespace = null } = {}) => {
  const out = []
  const where = `${resolved.id}.storage`
  const add = (code, path, message) => out.push(problem(code, `${where}.${path}`, message))
  const { values } = rowShape(resolved)
  const expected = new Set(values.map(slot))

  const d = csv.dialect
  if (typeof d.delimiter !== 'string' || d.delimiter.length !== 1 || d.delimiter === d.quote || /[\r\n]/.test(d.delimiter)) add('csv_dialect', 'csv.dialect.delimiter', 'The delimiter is one character that is not the quote or a line break.')
  if (typeof d.quote !== 'string' || d.quote.length !== 1) add('csv_dialect', 'csv.dialect.quote', 'The quote is one character.')
  if (!CSV_ENCODINGS.includes(d.encoding)) add('csv_dialect', 'csv.dialect.encoding', `The encoding is one of ${CSV_ENCODINGS.join(', ')}.`)
  if (typeof d.header !== 'boolean') add('csv_dialect', 'csv.dialect.header', 'header is true or false.')
  if (!LINE_ENDINGS.includes(d.lineEnding)) add('csv_dialect', 'csv.dialect.lineEnding', 'The line ending is LF or CRLF.')
  if (typeof csv.fileName !== 'string' || !/^[a-z0-9][a-z0-9_.-]{0,99}\.csv$/.test(csv.fileName)) add('csv_file', 'csv.fileName', 'The file name is lower-case and ends in .csv.')
  const mapped = (columns, kind) => {
    const seenColumns = new Set()
    const seenSlots = new Set()
    for (const item of columns) {
      const why = identifierProblem(item.column)
      if (why) add(`${kind}_column`, `${kind}.${slot(item)}`, `The column ${why}.`)
      if (seenColumns.has(item.column)) add(`${kind}_duplicate_column`, `${kind}.${item.column}`, 'A column appears once.')
      seenColumns.add(item.column)
      if (!expected.has(slot(item))) add(`${kind}_unknown_attribute`, `${kind}.${slot(item)}`, 'The column maps to no attribute of the entity.')
      else if (seenSlots.has(slot(item))) add(`${kind}_mapped_twice`, `${kind}.${slot(item)}`, 'An attribute maps to one column.')
      seenSlots.add(slot(item))
    }
    for (const name of expected) if (!seenSlots.has(name)) add(`${kind}_unmapped`, `${kind}.${name}`, 'The attribute has no column.')
  }
  mapped(csv.columns, 'csv')
  mapped(relational.columns, 'relational')

  for (const key of ['schema', 'table']) { const why = identifierProblem(relational[key]); if (why) add('relational_name', `relational.${key}`, `The ${key} ${why}.`) }
  if (resolved.kind !== 'delivered' && namespace && typeof relational.table === 'string' && !relational.table.startsWith(namespace)) add('namespace', 'relational.table', `A college's table starts with its namespace ${namespace}.`)
  for (const item of relational.columns) {
    if (item.type && !sqlTypeFits(item.type, item.sqlType, item.protection ? { kind: item.protection } : undefined)) add('relational_type', `relational.${slot(item)}`, item.protection && storesBytes({ kind: item.protection }) ? `An ${item.protection === 'hash' ? 'hashed' : 'encrypted'} column stores bytes (bytea), not ${item.sqlType}.` : `${item.sqlType} cannot hold a ${item.type} value.`)
    if (typeof item.nullable !== 'boolean') add('relational_nullable', `relational.${slot(item)}`, 'nullable is true or false.')
  }
  const columnNames = new Set(relational.columns.map((item) => item.column))
  if (!relational.primaryKey.length) add('relational_primary_key', 'relational.primaryKey', 'A stored entity has a primary key (its business keys).')
  for (const column of relational.primaryKey) {
    const found = relational.columns.find((item) => item.column === column)
    if (!found) add('relational_primary_key', `relational.primaryKey.${column}`, 'A primary key column is a column of the table.')
    else if (found.nullable) add('relational_primary_key', `relational.primaryKey.${column}`, 'A primary key column is not nullable.')
  }
  for (const [i, unique] of relational.uniqueKeys.entries()) if (!Array.isArray(unique) || !unique.length || unique.some((column) => !columnNames.has(column))) add('relational_unique_key', `relational.uniqueKeys.${i}`, 'A unique key lists columns of the table.')
  for (const index of relational.indexes) if (!isObject(index) || identifierProblem(index.name) || !Array.isArray(index.columns) || !index.columns.length || index.columns.some((column) => !columnNames.has(column))) add('relational_index', `relational.indexes.${index?.name ?? '#'}`, 'An index has a name and lists columns of the table.')
  for (const key of relational.foreignKeys) {
    const path = `relational.foreignKeys.${key.relationship}`
    if (key.columns.some((column) => !columnNames.has(column))) add('relational_foreign_key', path, 'A foreign key uses columns of the table.')
    const target = tables.get(key.references.entity)
    if (!target) { add('relational_foreign_key', path, 'The foreign key points at an entity with no table.'); continue }
    const targetKeys = [target.primaryKey, ...target.uniqueKeys].map((list) => list.join(','))
    if (!targetKeys.includes(key.references.columns.join(','))) add('relational_foreign_key', path, 'The foreign key points at the target table\'s primary key or a unique key.')
  }
  return out
}

/**
 * Both layouts of one entity, with their problems. Abstract entities have none.
 * @returns {{ ok: boolean, csv: object|null, relational: object|null, problems: object[], warnings: object[] }}
 */
export const resolveStorage = (dictionary, entityId) => {
  const result = resolveEntity(dictionary, entityId)
  if (!result.ok) return { ok: false, csv: null, relational: null, problems: result.errors, warnings: [] }
  if (result.entity.abstract) return { ok: true, csv: null, relational: null, problems: [], warnings: [] }
  const csv = csvLayout(result.entity)
  const relational = relationalLayout(dictionary, result.entity)
  const tables = new Map()
  for (const key of relational.foreignKeys) {
    const target = resolveEntity(dictionary, key.references.entity)
    if (target.ok && !target.entity.abstract) tables.set(target.entity.id, relationalLayout(dictionary, target.entity))
  }
  const problems = storageProblems(result.entity, { csv, relational, tables, namespace: dictionary?.namespace ?? null })
  const warnings = relational.unkeyedRelationships.map((name) => problem('relationship_unkeyed', `${entityId}.${name}`, 'The relationship has no key columns, so no foreign key is made; add keys: [{ attribute, targetAttribute }].'))
  return { ok: problems.length === 0, csv, relational, problems, warnings }
}

// ---- generators --------------------------------------------------------------------------------------------------

const csvCell = (value, dialect) => (value.includes(dialect.delimiter) || value.includes(dialect.quote) || /[\r\n]/.test(value) ? `${dialect.quote}${value.replaceAll(dialect.quote, dialect.quote + dialect.quote)}${dialect.quote}` : value)

/** The header row of a CSV layout (or of one of its child files). */
export const csvHeader = (layout) => layout.columns.map((item) => csvCell(item.column, layout.dialect ?? DEFAULT_CSV_DIALECT)).join((layout.dialect ?? DEFAULT_CSV_DIALECT).delimiter)

const EXAMPLE_VALUES = Object.freeze({ string: 'text', text: 'text', email: 'name@college.edu', code: 'code', boolean: 'true', integer: '0', number: '0', quantity: '0', money: '0.00', date: '2026-08-24', datetime: '2026-08-24T09:00:00Z' })

/** A blank import template from a CSV layout: the header row and one example row of the expected types. */
export const csvTemplate = (layout) => {
  const dialect = layout.dialect ?? DEFAULT_CSV_DIALECT
  return `${csvHeader(layout)}${dialect.lineEnding}${layout.columns.map((item) => csvCell(EXAMPLE_VALUES[item.type] ?? 'text', dialect)).join(dialect.delimiter)}${dialect.lineEnding}`
}

const quoteIdent = (name) => `"${String(name).replaceAll('"', '""')}"`
const qualified = (schema, table) => `${quoteIdent(schema)}.${quoteIdent(table)}`
const literal = (value) => (typeof value === 'number' || typeof value === 'boolean' ? String(value) : `'${String(value).replaceAll("'", "''")}'`)

const tableDdl = (table) => {
  const lines = table.columns.map((item) => `  ${quoteIdent(item.column)} ${item.sqlType}${item.nullable ? '' : ' NOT NULL'}${item.default !== undefined ? ` DEFAULT ${literal(item.default)}` : ''}`)
  lines.push(`  PRIMARY KEY (${table.primaryKey.map(quoteIdent).join(', ')})`)
  for (const unique of table.uniqueKeys ?? []) lines.push(`  UNIQUE (${unique.map(quoteIdent).join(', ')})`)
  for (const key of table.foreignKeys) lines.push(`  CONSTRAINT ${quoteIdent(key.name)} FOREIGN KEY (${key.columns.map(quoteIdent).join(', ')}) REFERENCES ${qualified(key.references.schema, key.references.table)} (${key.references.columns.map(quoteIdent).join(', ')})${key.onDelete === 'cascade' ? ' ON DELETE CASCADE' : ''}`)
  const create = `CREATE TABLE ${qualified(table.schema, table.table)} (\n${lines.join(',\n')}\n);`
  const indexes = (table.indexes ?? []).map((index) => `CREATE INDEX ${quoteIdent(index.name)} ON ${qualified(table.schema, table.table)} (${index.columns.map(quoteIdent).join(', ')});`)
  return [create, ...indexes].join('\n')
}

/** PostgreSQL DDL for a relational layout: the table, its child tables, keys and indexes. */
export const postgresDdl = (layout) => [tableDdl(layout), ...layout.children.map(tableDdl)].join('\n\n')

// ---- layout change classification -------------------------------------------------------------------------------

/**
 * Whether a change between two layouts of the same entity is additive or breaking for the files colleges send and the
 * tables that hold their data. Columns are matched by the attribute (and part) they map.
 * @returns {{ level: 'none'|'additive'|'breaking', reasons: object[] }}
 */
export const classifyLayoutChange = (before, after) => {
  const reasons = []
  const push = (level, code, path, message) => reasons.push({ level, code, path, message })
  const compareColumns = (kind, old, next, requiredOf) => {
    const a = new Map(old.map((item) => [slot(item), item]))
    const b = new Map(next.map((item) => [slot(item), item]))
    for (const [key, item] of a) {
      const now = b.get(key)
      if (!now) push('breaking', `${kind}_column_removed`, `${kind}.${key}`, 'A column was removed.')
      else {
        if (now.column !== item.column) push('breaking', `${kind}_column_renamed`, `${kind}.${key}`, 'A column was renamed.')
        if (kind === 'relational' && now.sqlType !== item.sqlType) push('breaking', 'relational_column_retyped', `${kind}.${key}`, 'A column type changed.')
        if (kind === 'relational' && item.nullable && !now.nullable) push('breaking', 'relational_column_required', `${kind}.${key}`, 'A nullable column became NOT NULL.')
      }
    }
    for (const [key, item] of b) if (!a.has(key)) push(requiredOf(item) ? 'breaking' : 'additive', `${kind}_column_added`, `${kind}.${key}`, requiredOf(item) ? 'A new required column breaks existing files and rows.' : 'A new optional column.')
  }
  if (before.csv && after.csv) {
    if (before.csv.fileName !== after.csv.fileName) push('breaking', 'csv_file_renamed', 'csv.fileName', 'The file name changed.')
    if (JSON.stringify(before.csv.dialect) !== JSON.stringify(after.csv.dialect)) push('breaking', 'csv_dialect_changed', 'csv.dialect', 'The CSV dialect changed.')
    compareColumns('csv', before.csv.columns, after.csv.columns, (item) => item.required)
    if (before.csv.columns.map(slot).filter((key) => after.csv.columns.some((item) => slot(item) === key)).join() !== after.csv.columns.map(slot).filter((key) => before.csv.columns.some((item) => slot(item) === key)).join()) push('additive', 'csv_columns_reordered', 'csv.columns', 'Columns were reordered; files are read by header.')
  }
  if (before.relational && after.relational) {
    if (before.relational.schema !== after.relational.schema || before.relational.table !== after.relational.table) push('breaking', 'relational_table_renamed', 'relational.table', 'The table moved or was renamed.')
    compareColumns('relational', before.relational.columns, after.relational.columns, (item) => !item.nullable && item.default === undefined)
    if (before.relational.primaryKey.join() !== after.relational.primaryKey.join()) push('breaking', 'relational_primary_key_changed', 'relational.primaryKey', 'The primary key changed.')
    const keys = (layout) => new Set(layout.foreignKeys.map((item) => `${item.columns.join(',')}>${item.references.table}`))
    const oldKeys = keys(before.relational)
    for (const key of keys(after.relational)) if (!oldKeys.has(key)) push('breaking', 'relational_foreign_key_added', 'relational.foreignKeys', 'A new foreign key can reject rows already stored.')
  }
  const order = { additive: 1, breaking: 2 }
  return { level: reasons.reduce((worst, item) => ((order[item.level] || 0) > (order[worst] || 0) ? item.level : worst), 'none'), reasons }
}

// ---- security definitions: owners, encryption at rest, encrypted, hashed and masked attributes (step 3.10.16) --------
//
// An ENTITY may declare `security: { owner, steward, custodian, encryptionAtRest: { required, keyRef } }`. The owner
// defaults to the entity's owner; the steward keeps the definitions; the custodian runs the store. encryptionAtRest says
// whether the entity's table and files are encrypted as a whole, and under which key.
//
// An ATTRIBUTE may declare `protection`:
//   { kind: 'none' }
//   { kind: 'mask', mask: { rule, unmaskedFor: [roles], size? }, owner? }
//       stored in clear, shown masked to everyone outside unmaskedFor
//   { kind: 'encrypt', algorithm, keyRef, deterministic?, purpose?, mask?, owner? }
//       stored as ciphertext (bytea); AES-256-GCM by default; AES-256-SIV is deterministic and only for a declared
//       equality lookup; an optional mask says how it is shown once decrypted to someone outside unmaskedFor
//   { kind: 'hash', algorithm, keyRef, purpose?, owner? }
//       stored as a keyed one-way hash (bytea) for lookup or de-duplication; never displayed and never masked
//
// Every keyRef is a secret REFERENCE (vault://institution/system/name, the setup orchestrator's pattern), never key
// material. Sensitive and restricted personal attributes need a protection, and an entity holding restricted personal
// data needs encryption at rest. validateDictionary reports both as errors, except on a draft entity, where they are
// warnings: a draft is unfinished, and it cannot leave draft until they are met. Key and foreign-key columns join tables, so they may only be masked. Protection is
// ordered none < mask < encrypt < hash: strengthening is additive, weakening is breaking and needs the data owner's
// approval under dictionary governance (3.10.13), and a descendant may never weaken what it inherits.

export const SECURITY_VERSION = '2026-12-02.dictionary-security.v1'
export const PROTECTION_KINDS = Object.freeze(['none', 'mask', 'encrypt', 'hash'])
export const PROTECTION_ALGORITHMS = Object.freeze({ encrypt: Object.freeze(['AES-256-GCM', 'AES-256-SIV']), hash: Object.freeze(['HMAC-SHA-256']) })
export const DEFAULT_ALGORITHMS = Object.freeze({ encrypt: 'AES-256-GCM', hash: 'HMAC-SHA-256' })
export const DETERMINISTIC_ALGORITHM = 'AES-256-SIV'
export const PROTECTION_PURPOSES = Object.freeze(['lookup', 'deduplicate'])
export const PROTECTED_CLASSIFICATIONS = Object.freeze(['sensitive', 'restricted'])
export const MASKED = '****'
/** The setup orchestrator's secret reference pattern (packages/setup-orchestrator/src/credential-references.js). */
export const KEY_REFERENCE = /^vault:\/\/[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)+$/i

/** The attribute types each mask rule applies to. */
export const MASK_RULE_TYPES = Object.freeze({
  full: Object.freeze([...ATTRIBUTE_TYPES]),
  'last-four': Object.freeze(['string', 'code', 'text']),
  'first-initial': Object.freeze(['string', 'text']),
  'partial-email': Object.freeze(['email']),
  'year-only': Object.freeze(['date', 'datetime']),
  'range-bucket': Object.freeze(['integer', 'number', 'quantity', 'money']),
})
export const MASK_RULES = Object.freeze(Object.keys(MASK_RULE_TYPES))
/** Below this length last-four reveals nothing: four characters of a short value are most of it. */
export const LAST_FOUR_MIN_LENGTH = 8

const strength = (protection) => PROTECTION_KINDS.indexOf(isObject(protection) && PROTECTION_KINDS.includes(protection.kind) ? protection.kind : 'none')
const protectionKind = (protection) => PROTECTION_KINDS[strength(protection)]
const unmaskRoles = (protection) => (isObject(protection?.mask) && Array.isArray(protection.mask.unmaskedFor) ? protection.mask.unmaskedFor : [])
/** Whether the column holds ciphertext or a hash rather than the value. */
export const storesBytes = (protection) => ['encrypt', 'hash'].includes(protectionKind(protection))

/** Whether a string looks like key material rather than a reference to it (PEM, long hex, or a mixed-case base64 run). */
export const looksLikeKeyMaterial = (value) => {
  if (typeof value !== 'string') return false
  if (/-----BEGIN|PRIVATE KEY/.test(value)) return true
  return value.split(/[/:]+/).some((segment) => /^[A-Fa-f0-9]{32,}$/.test(segment)
    || (/^[A-Za-z0-9+/_=-]{24,}$/.test(segment) && /[A-Z]/.test(segment) && /[a-z]/.test(segment) && /\d/.test(segment)))
}

/** Why a keyRef is not acceptable, or null. */
export const keyRefProblem = (value) => {
  if (!isText(value)) return 'keyRef names a secret reference such as vault://institution/keys/name.'
  if (looksLikeKeyMaterial(value)) return 'keyRef looks like key material; record a reference such as vault://institution/keys/name, never the key.'
  if (!KEY_REFERENCE.test(value)) return 'keyRef must look like vault://institution/system/name.'
  return null
}

// ---- mask rules ----------------------------------------------------------------------------------------------------

const asNumber = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

/**
 * The mask rules. Each is pure, takes a value and returns text that reveals no more than the rule allows; a value the
 * rule cannot read is fully masked. An absent value stays absent (null), since its absence is not hidden by masking.
 */
export const MASK_FUNCTIONS = Object.freeze({
  full: () => MASKED,
  'last-four': (value) => (typeof value === 'string' && [...value].length >= LAST_FOUR_MIN_LENGTH ? `${MASKED}${[...value].slice(-4).join('')}` : MASKED),
  'first-initial': (value) => {
    const first = typeof value === 'string' ? [...value.trim()][0] : undefined
    return first && /\p{L}/u.test(first) ? `${first.toLocaleUpperCase()}.` : MASKED
  },
  'partial-email': (value) => {
    const match = typeof value === 'string' ? /^([^\s@])[^\s@]*@([^\s@]+\.[^\s@]+)$/.exec(value) : null
    return match ? `${match[1]}${MASKED}@${match[2]}` : MASKED
  },
  'year-only': (value) => {
    const match = typeof value === 'string' ? /^(\d{4})-\d{2}-\d{2}(?:$|T)/.exec(value) : null
    return match ? match[1] : MASKED
  },
  'range-bucket': (value, { size } = {}) => {
    if (!(Number.isFinite(size) && size > 0)) return MASKED
    const money = isObject(value) && Number.isSafeInteger(value.minor) && typeof value.currency === 'string'
    const amount = money ? value.minor : asNumber(value)
    if (amount === null) return MASKED
    const low = Math.floor(amount / size) * size
    const text = `${low} to ${low + size}`
    return money ? `${text} ${value.currency} minor units` : text
  },
})

/** Apply one mask rule. */
export const applyMask = (rule, value, options = {}) => {
  const fn = MASK_FUNCTIONS[rule]
  if (!fn) throw new RangeError(`Unknown mask rule ${rule}.`)
  if (value === null || value === undefined) return null
  return fn(value, options)
}

/**
 * What a reader with `roles` is shown for an attribute's (decrypted) value. A hash is never shown. A masked or encrypted
 * attribute shows the value only to the roles in unmaskedFor; everyone else sees the mask (full when none is declared).
 */
export const displayValue = (attribute, value, roles = []) => {
  const protection = attribute?.protection
  const kind = protectionKind(protection)
  if (value === null || value === undefined) return null
  if (kind === 'none') return value
  if (kind === 'hash') return MASKED
  if (unmaskRoles(protection).some((role) => roles.includes(role))) return value
  const mask = isObject(protection.mask) ? protection.mask : { rule: 'full' }
  return applyMask(mask.rule, value, mask)
}

// ---- validation ----------------------------------------------------------------------------------------------------

const PROTECTION_KEYS = Object.freeze({
  none: ['kind', 'owner'],
  mask: ['kind', 'mask', 'owner'],
  encrypt: ['kind', 'algorithm', 'keyRef', 'deterministic', 'purpose', 'mask', 'owner'],
  hash: ['kind', 'algorithm', 'keyRef', 'purpose', 'owner'],
})

const maskProblems = (mask, type, add) => {
  if (!isObject(mask) || Object.keys(mask).some((key) => !['rule', 'unmaskedFor', 'size'].includes(key))) { add('bad_mask', 'mask is { rule, unmaskedFor, size? }.'); return }
  if (!MASK_RULES.includes(mask.rule)) add('bad_mask', `mask.rule is one of ${MASK_RULES.join(', ')}.`)
  else if (ATTRIBUTE_TYPES.includes(type) && !MASK_RULE_TYPES[mask.rule].includes(type)) add('mask_type', `The ${mask.rule} mask does not apply to a ${type} attribute.`)
  if (mask.rule === 'range-bucket' ? !(Number.isSafeInteger(mask.size) && mask.size > 0) : mask.size !== undefined) add('bad_mask', 'size is a positive whole number, and only for the range-bucket mask.')
  if (mask.unmaskedFor !== undefined && !(Array.isArray(mask.unmaskedFor) && mask.unmaskedFor.every(isText) && new Set(mask.unmaskedFor).size === mask.unmaskedFor.length)) add('bad_unmasked_for', 'unmaskedFor lists role names once each.')
}

/** Structural problems with an attribute's protection (roles are checked against the platform by validateDictionary). */
export const protectionProblems = (attribute, path) => {
  const out = []
  const add = (code, message) => out.push(problem(code, path, message))
  const protection = attribute?.protection
  if (!isObject(protection) || !PROTECTION_KINDS.includes(protection.kind)) return [problem('bad_protection', path, `protection is an object whose kind is one of ${PROTECTION_KINDS.join(', ')}.`)]
  const { kind } = protection
  for (const key of Object.keys(protection)) if (!PROTECTION_KEYS[kind].includes(key)) add(kind === 'hash' && key === 'mask' ? 'hash_masked' : 'bad_protection', kind === 'hash' && key === 'mask' ? 'A hashed attribute is never displayed, so it has no mask.' : `${key} does not apply to ${kind} protection.`)
  if (protection.owner !== undefined && !isText(protection.owner)) add('bad_protection', 'owner names the data owner.')
  if (kind === 'mask') { if (protection.mask === undefined) add('bad_mask', 'A masked attribute declares its mask rule.'); else maskProblems(protection.mask, attribute.type, add) }
  if (kind === 'encrypt' && protection.mask !== undefined) maskProblems(protection.mask, attribute.type, add)
  if (kind === 'encrypt' || kind === 'hash') {
    const why = keyRefProblem(protection.keyRef)
    if (why) add(looksLikeKeyMaterial(protection.keyRef) ? 'key_material' : 'bad_key_ref', why)
    if (protection.algorithm !== undefined && !PROTECTION_ALGORITHMS[kind].includes(protection.algorithm)) add('bad_algorithm', `${kind} uses one of ${PROTECTION_ALGORITHMS[kind].join(', ')}.`)
    if (protection.purpose !== undefined && !PROTECTION_PURPOSES.includes(protection.purpose)) add('bad_purpose', `purpose is one of ${PROTECTION_PURPOSES.join(', ')}.`)
  }
  if (kind === 'encrypt') {
    if (protection.deterministic !== undefined && typeof protection.deterministic !== 'boolean') add('bad_protection', 'deterministic is true or false.')
    const deterministic = protection.deterministic === true
    if (deterministic !== (protection.algorithm === DETERMINISTIC_ALGORITHM)) add('deterministic_algorithm', `Deterministic encryption uses ${DETERMINISTIC_ALGORITHM}, and ${DETERMINISTIC_ALGORITHM} is only used deterministically.`)
    if (deterministic && protection.purpose !== 'lookup') add('deterministic_without_lookup', 'Deterministic encryption reveals equal values, so it is only allowed where an equality lookup is declared (purpose: lookup).')
    if (!deterministic && protection.purpose !== undefined) add('bad_purpose', 'Only deterministic encryption has a lookup purpose.')
  }
  return out
}

/** Structural problems with an entity's security block. */
export const securityDefinitionProblems = (entity) => {
  const out = []
  const where = typeof entity?.id === 'string' ? entity.id : '(unnamed entity)'
  const add = (code, message) => out.push(problem(code, `${where}.security`, message))
  const security = entity?.security
  if (!isObject(security) || Object.keys(security).some((key) => !['owner', 'steward', 'custodian', 'encryptionAtRest'].includes(key))) return [problem('bad_security', `${where}.security`, 'security is { owner, steward, custodian, encryptionAtRest }.')]
  for (const key of ['owner', 'steward', 'custodian']) if (security[key] !== undefined && !isText(security[key])) add('bad_security', `${key} names a role or office.`)
  const rest = security.encryptionAtRest
  if (rest !== undefined) {
    if (!isObject(rest) || typeof rest.required !== 'boolean' || Object.keys(rest).some((key) => !['required', 'keyRef'].includes(key))) add('bad_security', 'encryptionAtRest is { required, keyRef }.')
    else if (rest.required || rest.keyRef !== undefined) {
      const why = keyRefProblem(rest.keyRef)
      if (why) add(looksLikeKeyMaterial(rest.keyRef) ? 'key_material' : 'bad_key_ref', why)
    }
  }
  return out
}

/** The security of a resolved entity: the nearest declaration up the chain, with the owner defaulting to the entity's owner. */
export const effectiveSecurity = (resolved) => {
  const declared = isObject(resolved?.security) ? resolved.security : {}
  return {
    owner: declared.owner ?? resolved?.owner ?? null,
    steward: declared.steward ?? null,
    custodian: declared.custodian ?? null,
    encryptionAtRest: isObject(declared.encryptionAtRest) ? { required: declared.encryptionAtRest.required === true, keyRef: declared.encryptionAtRest.keyRef ?? null } : { required: false, keyRef: null },
  }
}

const needsProtection = (attribute, { allPersonalData = false } = {}) => attribute.personalData === true && (allPersonalData || PROTECTED_CLASSIFICATIONS.includes(attribute.classification))

/**
 * Security problems with a resolved entity: unprotected sensitive or restricted personal attributes, restricted personal
 * data without encryption at rest, protected key columns and unknown unmask roles. `roles` is the list of known platform
 * roles (unchecked when null). Returns { errors, warnings }; with `require: false` the two requirements are warnings.
 * `allPersonalData` (guardrail G-038, step 7.10.52) holds every personal-data attribute to the standard, identity-class names and
 * identifiers included, not only sensitive and restricted ones: each needs encrypt, hash or mask protection.
 */
export const securityProblems = (resolved, { roles = null, require = true, allPersonalData = false } = {}) => {
  const errors = []
  const warnings = []
  const types = new Map(asList(resolved.types).map((item) => [item.id, item]))
  const at = (attribute) => `${(attribute.origin?.tightenedBy || []).at(-1) ?? attribute.origin?.entity ?? resolved.id}.${attribute.name}`
  const requirement = (item) => (require ? errors : warnings).push(item)
  const keyAttributes = new Set([...resolved.businessKeys, ...resolved.relationships.flatMap((item) => asList(item.keys).map((key) => key.attribute))])
  for (const attribute of resolved.attributes) {
    const kind = protectionKind(attribute.protection)
    if (needsProtection(attribute, { allPersonalData }) && kind === 'none') {
      const parts = attribute.type === 'composite' ? compositeParts(types.get(attribute.composite)) : []
      const partsCovered = parts.length > 0 && parts.filter((item) => needsProtection(item, { allPersonalData })).every((item) => protectionKind(item.protection) !== 'none')
      if (!partsCovered) requirement(problem('unprotected', at(attribute), `A ${attribute.classification} personal attribute needs encrypt, hash or mask protection.`))
    }
    if (keyAttributes.has(attribute.name) && storesBytes(attribute.protection)) errors.push(problem('key_protected', at(attribute), 'A key or foreign-key column joins tables, so it may only be masked, not encrypted or hashed.'))
    if (roles) for (const role of unmaskRoles(attribute.protection)) if (!roles.includes(role)) errors.push(problem('unknown_role', at(attribute), `unmaskedFor names ${role}, which is not a known platform role.`))
  }
  const holdsRestricted = resolved.attributes.some((attribute) => attribute.personalData === true && attribute.classification === 'restricted')
  if (holdsRestricted && !effectiveSecurity(resolved).encryptionAtRest.required) requirement(problem('at_rest_required', `${resolved.id}.security`, 'An entity holding restricted personal data is encrypted at rest (security.encryptionAtRest.required with a keyRef).'))
  return { errors, warnings }
}

// ---- change classification -------------------------------------------------------------------------------------------

/** Reasons a protection change weakens what was declared: [{ code, message }]. Empty when nothing weakened. */
export const protectionWeakening = (before, after) => {
  const out = []
  if (strength(after) < strength(before)) out.push({ code: 'protection_weakened', message: `Protection went from ${protectionKind(before)} to ${protectionKind(after)}.` })
  else if (strength(after) === strength(before) && protectionKind(after) !== 'none') {
    const added = unmaskRoles(after).filter((role) => !unmaskRoles(before).includes(role))
    if (added.length) out.push({ code: 'unmask_widened', message: 'More roles may see the unmasked value.' })
    if (isObject(before?.mask) && !isObject(after?.mask)) out.push({ code: 'mask_removed', message: 'The mask was removed.' })
    else if (isObject(before?.mask) && isObject(after?.mask) && before.mask.rule !== after.mask.rule && before.mask.rule === 'full') out.push({ code: 'mask_weakened', message: 'A full mask became a partial one.' })
    if (before?.deterministic !== true && after?.deterministic === true) out.push({ code: 'made_deterministic', message: 'Encryption became deterministic, which reveals equal values.' })
  }
  return out
}

/** Reasons a protection change strengthens what was declared. */
const protectionStrengthening = (before, after) => {
  if (strength(after) > strength(before)) return [{ code: 'protection_strengthened', message: `Protection went from ${protectionKind(before)} to ${protectionKind(after)}.` }]
  if (strength(after) === strength(before) && unmaskRoles(before).some((role) => !unmaskRoles(after).includes(role))) return [{ code: 'unmask_narrowed', message: 'Fewer roles may see the unmasked value.' }]
  return []
}

/** Entity security changes: owner and at-rest changes are breaking (they need the data owner); steward and custodian are additive. */
const compareSecurity = (before, after, where, note) => {
  const a = effectiveSecurity(before)
  const b = effectiveSecurity(after)
  if (a.encryptionAtRest.required && !b.encryptionAtRest.required) note('breaking', 'at_rest_removed', where, 'Encryption at rest was removed; the data owner approves it under dictionary governance.')
  else if (!a.encryptionAtRest.required && b.encryptionAtRest.required) note('additive', 'at_rest_added', where, 'The entity is now encrypted at rest.')
  else if (a.encryptionAtRest.keyRef !== b.encryptionAtRest.keyRef) note('breaking', 'at_rest_key_changed', where, 'The at-rest key changed; stored data must be re-encrypted.')
  if (a.owner !== b.owner) note('breaking', 'security_owner_changed', where, 'The data owner changed; the current owner approves it.')
  for (const key of ['steward', 'custodian']) if (a[key] !== b[key]) note('additive', `security_${key}_changed`, where, `The ${key} changed.`)
}

/** Whether a protection change on one attribute is none, additive or breaking, with reasons (for governance screens). */
export const classifyProtectionChange = (before, after) => {
  const reasons = [
    ...protectionWeakening(before, after).map((item) => ({ level: 'breaking', ...item, message: `${item.message} The data owner approves it under dictionary governance.` })),
    ...protectionStrengthening(before, after).map((item) => ({ level: 'additive', ...item })),
  ]
  if (!reasons.length && !sameValue(before ?? null, after ?? null)) reasons.push({ level: 'additive', code: 'protection_changed', message: 'The protection details changed without weakening it.' })
  if (!reasons.length) return { level: 'none', reasons }
  return { level: reasons.some((item) => item.level === 'breaking') ? 'breaking' : 'additive', reasons }
}

/** Delivered result-field classifications for room information and aggregate reporting. */
const roleField = (...unmaskedFor) => ({
  classification: 'restricted', protection: { kind: 'mask', mask: { rule: 'full', unmaskedFor } },
})
const publicField = { classification: 'public' }
export const SERVICE_RESULT_ENTITIES = Object.freeze({
  'highered.operations.space-availability': 'location',
  'highered.reports.metric': 'report_run',
})
const roomFields = {
  id: publicField, building: publicField, number: publicField, hours: publicField,
  capacity: roleField('operations-manager', 'staff', 'institution-admin', 'scheduler'),
  maintenanceNotes: roleField('operations-manager', 'institution-admin'),
}
const reportFields = {
  'enrollment.headcount': roleField('provost'),
  'registration.enrolled_seats': roleField('provost'),
  'finance.active_payment_plans': roleField('cfo'),
}
const visibleField = (attribute, roles) => attribute &&
  (attribute.classification === 'public' || protectionKind(attribute.protection) !== 'none') &&
  displayValue(attribute, true, roles) === true

/** Apply field masks after the final access decision. Unknown fields in a named-service response are withheld. */
export const projectServiceResult = (service, data, { roles, serviceOnly }, query = {}, published = {}) => {
  if (service === 'highered.operations.space-availability') {
    if (!Array.isArray(data?.rooms)) return serviceOnly ? { found: false } : data
    const rooms = data.rooms.map(room => Object.fromEntries(Object.entries(room).filter(([key]) =>
      Object.hasOwn(roomFields, key) && visibleField(roomFields[key], roles) &&
      (!Object.hasOwn(published, key === 'maintenanceNotes' ? 'maintenance_notes' : key) ||
        visibleField(published[key === 'maintenanceNotes' ? 'maintenance_notes' : key], roles)))))
    if (serviceOnly) return { found: data.found, rooms }
    return { found: data.found, rooms, free: data.free, busy: data.busy, term: data.term, basis: data.basis, notice: data.notice }
  }
  if (service === 'highered.reports.metric') {
    const field = typeof query.metric === 'string' ? query.metric.replaceAll('.', '_') : ''
    if (Object.hasOwn(published, field) && !visibleField(published[field], roles)) return { found: false }
  }
  if (service === 'highered.reports.metric' && (serviceOnly || roles.every(role => ['provost', 'cfo'].includes(role)))) {
    // These dictionary fields describe totals. Group membership, suppression counts and raw sample sizes are separate data.
    const metric = query.metric
    if (!Object.hasOwn(reportFields, metric) || !visibleField(reportFields[metric], roles) || query.by || !data?.found) return { found: false }
    const field = metric.split('.').at(-1)
    const rows = (data.rows ?? []).map(row => ({ values: { [field]: row.values?.[field] ?? null } }))
    return { found: true, asOf: data.asOf, rows }
  }
  return data
}
