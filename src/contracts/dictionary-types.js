/**
 * Reusable composite types for the data dictionary model (step 3.10.2).
 *
 * Each type is a dictionary composite. The part metadata is the same shape the
 * dictionary validator uses for attributes, so a caller can validate these values
 * with the same rules as every other dictionary field while keeping the library
 * reusable across modules and records.
 */
import { ATTRIBUTE_TYPES, attributeProblems, maskingRulesFromAttributes } from './data-dictionary.js'
import { CURRENCIES, validateCalendarDate } from './vocabularies.js'

export const DICTIONARY_TYPES_VERSION = '2026-11-08.dictionary-types.v1'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim() !== ''
const E164 = /^\+[1-9]\d{7,14}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DOCUMENT_REF = /^[A-Za-z0-9][A-Za-z0-9._:-]*(?:\/[A-Za-z0-9][A-Za-z0-9._:-]*){0,3}$/

const part = (name, type, description, extra = {}) => ({
  name,
  type,
  cardinality: extra.cardinality ?? 'one',
  description,
  classification: extra.classification ?? 'public',
  personalData: extra.personalData ?? false,
  authority: extra.authority ?? 'source-system',
  retention: extra.retention ?? 'P7Y',
  ...extra,
})

const composite = (id, title, description, parts, extra = {}) => Object.freeze({
  id,
  title,
  description,
  classification: extra.classification ?? 'sensitive',
  personalData: extra.personalData ?? true,
  parts: Object.freeze(parts.map((item) => Object.freeze(item))),
})

export const PERSON_NAME_TYPE = composite('person_name', 'Person name', 'A legal, preferred or chosen name for a person.', [
  part('prefix', 'string', 'A title before the name, such as Dr.', { cardinality: 'optional', maxLength: 40, classification: 'identity', personalData: true }),
  part('given', 'string', 'The given or first name.', { maxLength: 120, classification: 'identity', personalData: true }),
  part('middle', 'string', 'A middle name or names.', { cardinality: 'optional', maxLength: 120, classification: 'identity', personalData: true }),
  part('family', 'string', 'The family or last name.', { maxLength: 120, classification: 'identity', personalData: true }),
  part('suffix', 'string', 'A generation or title suffix.', { cardinality: 'optional', maxLength: 40, classification: 'identity', personalData: true }),
  part('preferred', 'boolean', 'Whether this is the person’s preferred form of the name.', { classification: 'identity', personalData: true }),
  part('verified', 'boolean', 'Whether the institution has verified the name.', { classification: 'identity', personalData: true }),
])

export const ADDRESS_TYPE = composite('address', 'Postal address', 'A postal address with a type, lines, locality, region, postal code, country and the dates the address is in force.', [
  part('address_type', 'string', 'The reason the address is used.', {
    enum: ['mailing', 'permanent', 'billing', 'campus'],
    allowOther: false,
    classification: 'sensitive',
    personalData: true,
    maxLength: 20,
  }),
  part('line1', 'string', 'The first address line.', { maxLength: 120, classification: 'sensitive', personalData: true }),
  part('line2', 'string', 'A second address line, if any.', { cardinality: 'optional', maxLength: 120, classification: 'sensitive', personalData: true }),
  part('line3', 'string', 'A third address line, if any.', { cardinality: 'optional', maxLength: 120, classification: 'sensitive', personalData: true }),
  part('locality', 'string', 'The city, town or municipality.', { maxLength: 120, classification: 'sensitive', personalData: true }),
  part('region', 'string', 'The state, province or region, when the country uses one.', { cardinality: 'optional', maxLength: 120, classification: 'sensitive', personalData: true }),
  part('postal_code', 'string', 'The postal or zip code.', { cardinality: 'optional', maxLength: 32, classification: 'sensitive', personalData: true }),
  part('country', 'string', 'The ISO 3166-1 alpha-2 country code.', { pattern: '^[A-Z]{2}$', maxLength: 2, classification: 'sensitive', personalData: true }),
  part('valid_from', 'date', 'The first day the address is in force.', { cardinality: 'optional', classification: 'sensitive', personalData: true }),
  part('valid_to', 'date', 'The last day the address is in force, if it ends.', { cardinality: 'optional', classification: 'sensitive', personalData: true }),
  part('preferred', 'boolean', 'Whether this is the preferred address.', { classification: 'sensitive', personalData: true }),
  part('verified', 'boolean', 'Whether the address has been verified.', { classification: 'sensitive', personalData: true }),
], { classification: 'sensitive', personalData: true })

export const PHONE_TYPE = composite('phone', 'Phone number', 'A phone number suitable for outbound contact and validation.', [
  part('phone_type', 'string', 'The purpose of the phone number.', {
    enum: ['mobile', 'home', 'work', 'fax', 'other'],
    allowOther: false,
    classification: 'sensitive',
    personalData: true,
    maxLength: 20,
  }),
  part('number', 'string', 'The phone number in E.164 form.', { pattern: '^\\+[1-9]\\d{7,14}$', classification: 'sensitive', personalData: true }),
  part('extension', 'string', 'The optional extension for a desk or office number.', { cardinality: 'optional', maxLength: 20, classification: 'sensitive', personalData: true }),
  part('text_capable', 'boolean', 'Whether the person consents to text messages.', { classification: 'sensitive', personalData: true }),
  part('verified', 'boolean', 'Whether the number was checked against a source.', { classification: 'sensitive', personalData: true }),
], { classification: 'sensitive', personalData: true })

export const EMAIL_TYPE = composite('email', 'Email address', 'A contact email address with its purpose and verification state.', [
  part('email_type', 'string', 'The purpose of the email address.', {
    enum: ['personal', 'work', 'school', 'other'],
    allowOther: false,
    classification: 'sensitive',
    personalData: true,
    maxLength: 20,
  }),
  part('address', 'email', 'The email address itself.', { classification: 'sensitive', personalData: true }),
  part('verified', 'boolean', 'Whether the address has been verified.', { classification: 'sensitive', personalData: true }),
], { classification: 'sensitive', personalData: true })

export const EXTERNAL_IDENTIFIER_TYPE = composite('external_identifier', 'External identifier', 'An identifier issued by another system that maps to the person or record.', [
  part('system', 'string', 'The system or domain that issued the identifier.', { maxLength: 120, classification: 'identity', personalData: true }),
  part('value', 'string', 'The value the other system uses.', { maxLength: 200, classification: 'identity', personalData: true }),
  part('issued_by', 'string', 'The office, service or person that issued it.', { cardinality: 'optional', maxLength: 120, classification: 'identity', personalData: true }),
  part('verified', 'boolean', 'Whether the identifier was checked against a source document.', { classification: 'identity', personalData: true }),
], { classification: 'identity', personalData: true })

export const MONEY_TYPE = composite('money', 'Money amount', 'A money amount in integer minor units with an ISO 4217 currency code.', [
  part('minor', 'integer', 'The minor-units amount. For USD this is cents.', { min: 0, classification: 'sensitive', personalData: true }),
  part('currency', 'string', 'The ISO 4217 currency code.', { pattern: '^[A-Z]{3}$', maxLength: 3, classification: 'sensitive', personalData: true }),
], { classification: 'sensitive', personalData: true })

export const PERIOD_TYPE = composite('period', 'Period', 'A time period with a start and, optionally, an end.', [
  part('start', 'date', 'The first day in the period.', { classification: 'sensitive', personalData: true }),
  part('end', 'date', 'The last day in the period, if it ends.', { cardinality: 'optional', classification: 'sensitive', personalData: true }),
  part('open_ended', 'boolean', 'Whether the period continues without a known end date.', { classification: 'sensitive', personalData: true }),
], { classification: 'sensitive', personalData: true })

export const CODED_VALUE_TYPE = composite('coded_value', 'Coded value', 'A value from a vocabulary or code set.', [
  part('vocabulary', 'string', 'The vocabulary identifier.', { maxLength: 80, classification: 'public', personalData: false }),
  part('value', 'string', 'The canonical value id within the vocabulary.', { maxLength: 80, classification: 'public', personalData: false }),
  part('label', 'string', 'The human label for the value, as shown in an interface.', { cardinality: 'optional', maxLength: 120, classification: 'public', personalData: false }),
], { classification: 'public', personalData: false })

export const DOCUMENT_REFERENCE_TYPE = composite('document_reference', 'Document reference', 'A reference to a document or file stored elsewhere.', [
  part('system', 'string', 'The system the document comes from.', { maxLength: 80, classification: 'sensitive', personalData: true }),
  part('document_id', 'string', 'The identifier the system gives the document.', { maxLength: 200, classification: 'sensitive', personalData: true }),
  part('document_type', 'string', 'The document type or category.', { maxLength: 80, classification: 'sensitive', personalData: true }),
  part('uri', 'string', 'The file store or external reference for the document.', { cardinality: 'optional', maxLength: 250, classification: 'sensitive', personalData: true }),
  part('verified', 'boolean', 'Whether the document has been checked.', { classification: 'sensitive', personalData: true }),
], { classification: 'sensitive', personalData: true })

export const DICTIONARY_TYPE_LIBRARY = Object.freeze([
  PERSON_NAME_TYPE,
  ADDRESS_TYPE,
  PHONE_TYPE,
  EMAIL_TYPE,
  EXTERNAL_IDENTIFIER_TYPE,
  MONEY_TYPE,
  PERIOD_TYPE,
  CODED_VALUE_TYPE,
  DOCUMENT_REFERENCE_TYPE,
])

export const DICTIONARY_TYPES = Object.freeze(Object.fromEntries(DICTIONARY_TYPE_LIBRARY.map((type) => [type.id, type])))

export const dictionaryTypeFor = (id) => DICTIONARY_TYPES[id] ?? null

export const isE164Number = (value) => typeof value === 'string' && E164.test(value)
export const isEmailAddress = (value) => typeof value === 'string' && EMAIL.test(value)
export const isDocumentReference = (value) => typeof value === 'string' && DOCUMENT_REF.test(value)

const partCheck = (part, value, path, out = []) => {
  const base = { name: part.name, type: part.type, cardinality: part.cardinality ?? 'one', description: part.description, classification: part.classification ?? 'public', personalData: part.personalData ?? false }
  if (part.type === 'string') {
    if (typeof value !== 'string') return out.push({ path, code: 'wrong_type', message: 'The value is not text.' }), out
    const max = Number.isInteger(part.maxLength) ? part.maxLength : 200
    if (value.length > max) return out.push({ path, code: 'too_long', message: `The value is longer than ${max} characters.` }), out
    if (part.pattern && !new RegExp(part.pattern, 'u').test(value)) return out.push({ path, code: 'pattern', message: 'The value does not match the required form.' }), out
    if (part.name === 'currency' && !CURRENCIES[value]) return out.push({ path, code: 'not_allowed', message: 'The currency is not an ISO 4217 code the platform accepts.' }), out
    if (Array.isArray(part.enum) && !part.enum.includes(value)) return out.push({ path, code: 'not_allowed', message: 'The value is not in the allowed values for this part.' }), out
    return out
  }
  if (part.type === 'email') {
    if (!isEmailAddress(value)) return out.push({ path, code: 'bad_email', message: 'The value is not an email address.' }), out
    return out
  }
  if (part.type === 'date') {
    if (typeof value !== 'string' || !validateCalendarDate(value).ok) return out.push({ path, code: 'bad_date', message: 'The value is not a calendar date.' }), out
    return out
  }
  if (part.type === 'boolean') {
    if (typeof value !== 'boolean') return out.push({ path, code: 'wrong_type', message: 'The value is not a boolean.' }), out
    return out
  }
  if (part.type === 'integer') {
    if (!Number.isSafeInteger(value)) return out.push({ path, code: 'not_integer', message: 'The value is not a whole number.' }), out
    if (Number.isInteger(part.min) && value < part.min) return out.push({ path, code: 'below_min', message: 'The value is below the allowed minimum.' }), out
    return out
  }
  if (part.type === 'money') {
    if (!isObject(value) || !Number.isSafeInteger(value.minor) || !CURRENCIES[value.currency]) return out.push({ path, code: 'bad_money', message: 'The amount must be an object with minor units and a currency code.' }), out
    return out
  }
  if (part.type === 'code') {
    if (typeof value !== 'string') return out.push({ path, code: 'wrong_type', message: 'The value is not text.' }), out
    if (Array.isArray(part.enum) && !part.enum.includes(value)) return out.push({ path, code: 'not_allowed', message: 'The value is not in the allowed values for this part.' }), out
    return out
  }
  if (part.type === 'text') {
    if (typeof value !== 'string') return out.push({ path, code: 'wrong_type', message: 'The value is not text.' }), out
    return out
  }
  return out
}

export const validateDictionaryType = (type) => {
  if (!isObject(type) || typeof type.id !== 'string') return [{ code: 'bad_type', message: 'A composite type is an object with an id.' }]
  const errors = []
  if (!Array.isArray(type.parts)) return [{ code: 'bad_parts', message: 'A composite type needs a parts list.' }]
  if (!isText(type.title)) errors.push({ code: 'bad_title', message: 'The type title is short text.' })
  if (!isText(type.description)) errors.push({ code: 'bad_description', message: 'The type description is short text.' })
  for (const partItem of type.parts) {
    if (!isObject(partItem) || typeof partItem.name !== 'string') {
      errors.push({ code: 'bad_part', message: 'Each part must be an object with a name.' })
      continue
    }
    if (!ATTRIBUTE_TYPES.includes(partItem.type)) {
      errors.push({ code: 'bad_type', path: partItem.name, message: `The part type must be one of ${ATTRIBUTE_TYPES.join(', ')}.` })
    }
    if (!isText(partItem.description)) {
      errors.push({ code: 'bad_description', path: partItem.name, message: 'Each part needs a description sentence.' })
    }
    if (typeof partItem.classification !== 'string') {
      errors.push({ code: 'bad_classification', path: partItem.name, message: 'Each part names a classification.' })
    }
    if (typeof partItem.personalData !== 'boolean') {
      errors.push({ code: 'bad_personal_data', path: partItem.name, message: 'Each part names whether it is personal data.' })
    }
    const problems = attributeProblems(partItem, partItem.name, { types: new Map() })
    if (problems.length) errors.push(...problems)
  }
  return errors
}

export const validateDictionaryTypeValue = (typeId, value) => {
  const type = dictionaryTypeFor(typeId)
  if (!type) return { ok: false, errors: [{ code: 'unknown_type', message: 'The dictionary type is not in the library.' }] }
  const errors = []
  const seen = new Set()
  if (!isObject(value)) return { ok: false, errors: [{ code: 'wrong_type', message: 'The value is not an object.' }] }
  for (const partItem of type.parts) {
    const key = partItem.name
    seen.add(key)
    const present = Object.hasOwn(value, key)
    if (present) {
      const found = partCheck(partItem, value[key], key)
      if (found.length) errors.push(...found)
    } else if (partItem.cardinality === 'one') {
      errors.push({ path: key, code: 'required', message: 'A required part is missing.' })
    }
  }
  for (const key of Object.keys(value)) {
    if (!seen.has(key)) errors.push({ path: key, code: 'unknown_part', message: 'The value carries a part the composite does not define.' })
  }
  return { ok: errors.length === 0, errors }
}

export const validateDictionaryTypeLibrary = (library = DICTIONARY_TYPE_LIBRARY) => {
  const errors = []
  const seen = new Set()
  for (const type of library) {
    if (!isObject(type) || typeof type.id !== 'string') {
      errors.push({ code: 'bad_type', message: 'A library item must be a type object.' })
      continue
    }
    if (seen.has(type.id)) errors.push({ code: 'duplicate_id', message: `Duplicate type id ${type.id}.` })
    seen.add(type.id)
    errors.push(...validateDictionaryType(type).map((item) => ({ ...item, path: item.path ?? type.id })))
  }
  return { ok: errors.length === 0, errors }
}

export const librarySummary = (library = DICTIONARY_TYPE_LIBRARY) => library.map((item) => ({ id: item.id, title: item.title, classification: item.classification, personalData: item.personalData }))

export const DICTIONARY_TYPE_IDS = Object.freeze(DICTIONARY_TYPE_LIBRARY.map((item) => item.id))

// ---- free-text masking and restricted topics (step 7.10.48) -----------------------------------------------------
//
// The dictionary owns how a person's identifiers and sensitive matters are recognised in free text. ai-context applies
// these rules; it holds none of its own. A rule says what a value looks like and what stands in for it. `source` is a
// regular expression (flags in `flags`); rules run in this order, so a more specific kind comes before a general one.
export const MASKING_RULES_VERSION = '2026-12-07.masking-rules.v1'
export const MASKING_RULES = Object.freeze([
  { id: 'email', source: '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+', flags: 'g', placeholder: '[email]', description: 'An email address.' },
  { id: 'national_id', source: '\\b\\d{3}-\\d{2}-\\d{4}\\b', flags: 'g', placeholder: '[id]', description: 'A national identifier written 123-45-6789.' },
  { id: 'student_id', source: '\\b[A-Za-z]\\d{6,9}\\b', flags: 'g', placeholder: '[id]', description: 'A student or employee identifier: a letter and six to nine digits.' },
  { id: 'money_amount', source: '[$€£]\\s?\\d[\\d,]*(?:\\.\\d+)?|\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:dollars|usd)\\b', flags: 'gi', placeholder: '[amount]', description: 'A money amount.' },
  { id: 'phone', source: '\\+?\\d(?:[\\s().-]{0,2}\\d){9,}', flags: 'g', placeholder: '[phone]', description: 'A phone number of ten or more digits in any common written form, such as +1 (555) 867 5309.' },
  { id: 'long_number', source: '\\b\\d{7,}\\b', flags: 'g', placeholder: '[number]', description: 'Any other run of seven or more digits.' },
  { id: 'titled_name', source: "\\b(?:Dr|Mr|Mrs|Ms|Mx|Prof|Professor|Dean|Coach|Nurse|Officer)\\.?\\s+[A-Z][\\w'’-]*(?:\\s+[A-Z][\\w'’-]*)?", flags: 'g', placeholder: '[name]', description: 'A name with a title.' },
])

/** Matters that are never sent to a model. A stem matches at the start of a word, so "aid" and "paid" never match "aid-" stems. */
export const RESTRICTED_TOPICS = Object.freeze({
  health: Object.freeze(['diagnos', 'disorder', 'hiv', 'cancer', 'chemo', 'diabet', 'epilep', 'seizure', 'asthma', 'migraine', 'concussion', 'prescri', 'medication']),
  mental_health: Object.freeze(['depress', 'anxiety', 'panic attack', 'adhd', 'autis', 'bipolar', 'schizo', 'ptsd', 'trauma', 'suicid', 'self-harm', 'self harm', 'therap', 'psychiatr', 'psycholog', 'counsel']),
  substance_use: Object.freeze(['overdose', 'addict', 'rehab']),
  reproductive_health: Object.freeze(['pregnan', 'miscarriage', 'abortion']),
  disability: Object.freeze(['disab']),
  sexual_conduct: Object.freeze(['sexual', 'assault', 'harass', 'title ix']),
  immigration: Object.freeze(['immigra', 'undocumented', 'daca', 'asylum', 'refugee']),
  criminal_record: Object.freeze(['arrest', 'criminal']),
})

/** Personal-data pattern parts that deliberately have no free-text rule, each with the reason. Checked against the library by a test. */
export const MASKING_EXEMPTIONS = Object.freeze({
  'address.country': 'An ISO country code is two capital letters; a rule would mask ordinary words such as US and ID.',
  'money.currency': 'An ISO currency code is three capital letters; a rule would mask ordinary words such as USD in a sentence about a fee.',
})

/** Rules the delivered dictionary derives from its own personal-data pattern parts. */
export const deliveredAttributeMaskingRules = () => DICTIONARY_TYPE_LIBRARY.flatMap((type) => maskingRulesFromAttributes(type.parts, { prefix: `${type.id}.`, exempt: MASKING_EXEMPTIONS }).rules)

/** Every delivered rule, in the order they run: the named kinds first, then the rules derived from personal-data pattern parts. */
export const deliveredMaskingRules = () => [...MASKING_RULES, ...deliveredAttributeMaskingRules()]
