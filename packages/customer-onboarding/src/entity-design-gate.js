import { createHash } from 'node:crypto'
import { ENTITIES } from './templates.js'
import { describeEntity } from './entity-descriptors.js'
import { MODULE_OWNED_ENTITY_TEMPLATES, describeModuleOwnedEntity } from './module-owned-entity-designs.js'
import { ENTITY_DESIGN_EXCEPTIONS } from './entity-design-exceptions.js'
import { expectsVocabulary, validateEntityDesign } from '../../../src/contracts/entity-design.js'
import { CURRENCIES, resolveVocabulary } from '../../../src/contracts/vocabularies.js'

/**
 * The entity design gate (step 3.9.5). It fails a new or changed entity that does not meet the standard in
 * src/contracts/entity-design.js, and says what is wrong and which rule applies. Node only (it hashes): it is not
 * exported from index.js, which stays browser-safe.
 *
 * What is checked, for every entity of the onboarding templates:
 *  - design: every required envelope item, entity declaration and field metadata item (validateEntityDesign);
 *  - vocabulary: a status, kind or type column (and level, role, scope and the like) names a code set that exists;
 *  - money: an amount column is a money field with an ISO 4217 unit, never a plain decimal number of dollars.
 *
 * An existing entity that cannot meet the standard yet may be listed in entity-design-exceptions.js with a reason.
 * The exception holds only while the entity is unchanged: it records a fingerprint of the template and its design,
 * and any change to the entity voids it, so the changed entity is checked in full.
 */
export const GATE_RULES = Object.freeze({
  design: 'Entity design standard (G-001, src/contracts/entity-design.js): every stored entity declares its envelope, owner, source, supply, keys, personal data and lifecycle, and every field its description, type, classification and personal-data flag.',
  vocabulary: 'Entity design standard, vocabularies: a status, kind or type column names a registered code set (src/contracts/vocabularies.js).',
  money: 'Entity design standard, money: an amount is a money field with a currency, held as integer minor units; it is never a plain decimal number of dollars.',
  exception: 'Entity design gate: an exception names an existing entity and gives a reason, and holds only while the entity is unchanged.',
  undescribed: 'Entity design standard (G-001): an entity in the templates has a design entry (entity-descriptors.js) and a supply entry (beta-entities.js).',
})

const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

/** A short hash of an entity's template and design, so a change of either can be seen. */
export const fingerprintEntity = (template, descriptor) => createHash('sha256').update(stable({ template, descriptor })).digest('hex').slice(0, 16)

const problem = (entity, path, rule, message) => ({ entity, path, rule, message, ruleText: GATE_RULES[rule] })

/** The problems one described entity has. */
export const checkEntity = (entityId, descriptor) => {
  if (!descriptor) return [problem(entityId, '', 'undescribed', `${entityId} has no design entry or no supply entry, so none of its required items exist.`)]
  const problems = []
  const enforceVocabulary = descriptor.enforcement?.vocabulary !== false
  const result = validateEntityDesign(descriptor)
  for (const entry of result.errors) problems.push(problem(entityId, entry.path, 'design', entry.message))
  for (const field of descriptor.fields || []) {
    const path = `${entityId}.fields.${field.id}`
    const vocabularyId = typeof field.vocabulary === 'string' ? field.vocabulary : null
    if (enforceVocabulary && expectsVocabulary(field.id) && !(field.type === 'code' && vocabularyId && resolveVocabulary(vocabularyId))) {
      problems.push(problem(entityId, path, 'vocabulary', `${field.id} looks like a status, kind or type but has no registered vocabulary${vocabularyId ? ` (${vocabularyId} is not in the registry)` : ''}. Add a code set to vocabularies.js and bind it in COLUMN_VOCABULARIES.`))
    }
    if (/(^|_)amount$/.test(field.id) && field.type !== 'money') {
      problems.push(problem(entityId, path, 'money', `${field.id} is an amount held as ${field.type || 'an undeclared type'}, a decimal of dollars. Declare it as money with a currency unit.`))
    }
    if (field.type === 'money' && !Object.hasOwn(CURRENCIES, field.unit)) {
      problems.push(problem(entityId, path, 'money', `${field.id} is money without a known ISO 4217 currency (unit ${field.unit ?? 'missing'}).`))
    }
  }
  return problems
}

/**
 * Run the gate.
 * @param {{ entities?: object, exceptions?: object, describe?: Function }} [input]
 * @returns {{ ok: boolean, problems: object[], checked: string[], excepted: string[], voided: string[] }}
 */
export const runEntityDesignGate = ({
  entities = ENTITIES,
  moduleEntities = MODULE_OWNED_ENTITY_TEMPLATES,
  exceptions = ENTITY_DESIGN_EXCEPTIONS,
  describe = describeEntity,
  describeModule = describeModuleOwnedEntity,
} = {}) => {
  const problems = []
  const checked = []
  const excepted = []
  const voided = []
  const allEntities = { ...entities, ...moduleEntities }
  for (const [id, exception] of Object.entries(exceptions)) {
    if (!Object.hasOwn(allEntities, id)) problems.push(problem(id, '', 'exception', `The exception for ${id} names an entity that does not exist. Remove it.`))
    else if (typeof exception?.reason !== 'string' || exception.reason.trim().length < 20) problems.push(problem(id, '', 'exception', `The exception for ${id} gives no reason (at least 20 characters saying why it cannot meet the standard yet and which step will fix it).`))
  }
  const ids = [...Object.keys(entities), ...Object.keys(moduleEntities)]
  for (const id of ids) {
    const isModule = Object.hasOwn(moduleEntities, id)
    const descriptor = isModule ? describeModule(id) : describe(id, entities)
    const template = isModule ? moduleEntities[id] : entities[id]
    const exception = exceptions[id]
    if (exception && typeof exception.reason === 'string' && exception.reason.trim().length >= 20) {
      const current = descriptor ? fingerprintEntity(template, descriptor) : 'undescribed'
      if (current === exception.fingerprint) { excepted.push(id); continue }
      voided.push(id)
    }
    checked.push(id)
    problems.push(...checkEntity(id, descriptor))
  }
  return { ok: problems.length === 0, problems, checked, excepted, voided }
}
