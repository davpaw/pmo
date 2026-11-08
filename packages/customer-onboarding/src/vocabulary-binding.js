import { ENTITIES } from './templates.js'
import { expectsVocabulary } from '../../../src/contracts/entity-design.js'
import { COLUMN_VOCABULARIES, DEFAULT_CURRENCY, normaliseValue, parseMoney, resolveVocabulary } from '../../../src/contracts/vocabularies.js'

/**
 * How the onboarding templates use the vocabulary and unit registry (step 3.9.2). This reports the binding, which
 * column uses which code set and which columns hold money, and applies it to one row. It changes no template: the
 * retrofit (step 3.9.3) reads this and writes the column metadata.
 *
 * Money columns are found by name (a column called `amount`, or ending `_amount`). `points` on grades is quality points,
 * not money. A money column that already has `min: 0` refuses negatives; one with no minimum keeps accepting them, so
 * nothing that loads today stops loading, and the report names those columns so the retrofit can decide.
 */
const MONEY_COLUMN = /(^|_)amount$/

export const moneyColumnsOf = (entityId, entity) => entity.columns
  .filter((column) => MONEY_COLUMN.test(column.id))
  .map((column) => ({
    column: column.id,
    currency: DEFAULT_CURRENCY,
    allowNegative: column.min === 0 ? false : true,
    templateMinimum: column.min ?? null,
    decidedBy: column.min === 0 ? 'template minimum' : 'no template minimum; negatives still accepted',
    key: `${entityId}.${column.id}`,
  }))

/** The binding for one template entity: its code-set columns, its money columns, and what is not covered. */
export const bindEntity = (entityId, entity = ENTITIES[entityId]) => {
  const vocabularies = []
  const missing = []
  for (const column of entity.columns) {
    const key = `${entityId}.${column.id}`
    const vocabularyId = Object.hasOwn(COLUMN_VOCABULARIES, key) ? COLUMN_VOCABULARIES[key] : null
    if (vocabularyId) {
      const vocab = resolveVocabulary(vocabularyId)
      const ids = vocab.values.map((item) => item.id)
      vocabularies.push({
        column: column.id, vocabulary: vocabularyId, mode: vocab.mode,
        templateLimit: column.oneOf ? [...column.oneOf] : null,
        // A template limit and the registry must say the same thing in the same order.
        limitMatchesRegistry: column.oneOf ? column.oneOf.length === ids.length && column.oneOf.every((word, index) => word === ids[index]) : null,
      })
    } else if (expectsVocabulary(column.id)) missing.push(column.id)
  }
  return { entity: entityId, vocabularies, money: moneyColumnsOf(entityId, entity), missing }
}

/** The binding for every template entity, with totals the conformance report can quote. */
export const bindAll = (entities = ENTITIES) => {
  const bindings = Object.keys(entities).map((id) => bindEntity(id, entities[id]))
  const bound = bindings.flatMap((item) => item.vocabularies.map((entry) => ({ entity: item.entity, ...entry })))
  const known = new Set(Object.keys(entities).flatMap((id) => entities[id].columns.map((column) => `${id}.${column.id}`)))
  return {
    bindings,
    columnsExpectingVocabulary: bound.length + bindings.reduce((sum, item) => sum + item.missing.length, 0),
    columnsBound: bound.length,
    columnsMissing: bindings.flatMap((item) => item.missing.map((column) => `${item.entity}.${column}`)),
    bindingsWithNoColumn: Object.keys(COLUMN_VOCABULARIES).filter((key) => !known.has(key)),
    moneyColumns: bindings.flatMap((item) => item.money.map((entry) => entry.key)),
    moneyColumnsAcceptingNegatives: bindings.flatMap((item) => item.money.filter((entry) => entry.allowNegative).map((entry) => entry.key)),
  }
}

/**
 * Apply the binding to one row. A recognised code becomes its canonical id and the spelling that came in is kept in
 * `original`; an unlisted value in an open code set stays as written; a value that does not match a closed code set is
 * quarantined and left as written (never coerced). Money columns become integer minor units, or an error.
 *
 * @returns {{ values: object, original: object, results: Array<{ column: string, vocabulary: string, result: object }>,
 *   quarantined: Array<{ column: string, vocabulary: string, reason: string }>, money: object, moneyErrors: Array<{ column: string, reason: string }> }}
 */
export const applyBindings = (entityId, row, entities = ENTITIES) => {
  const binding = bindEntity(entityId, entities[entityId])
  const values = { ...row }
  const original = {}
  const results = []
  const quarantined = []
  for (const entry of binding.vocabularies) {
    if (!Object.hasOwn(row, entry.column)) continue
    const result = normaliseValue(entry.vocabulary, row[entry.column])
    results.push({ column: entry.column, vocabulary: entry.vocabulary, result })
    if (!result.ok) quarantined.push({ column: entry.column, vocabulary: entry.vocabulary, reason: result.quarantine.reason })
    else if (result.id !== null && result.id !== row[entry.column]) { original[entry.column] = row[entry.column]; values[entry.column] = result.id }
  }
  const money = {}
  const moneyErrors = []
  for (const entry of binding.money) {
    if (!Object.hasOwn(row, entry.column) || row[entry.column] === '' || row[entry.column] === null || row[entry.column] === undefined) continue
    const parsed = parseMoney(row[entry.column], { currency: entry.currency, allowNegative: entry.allowNegative })
    if (parsed.ok) money[entry.column] = { minor: parsed.minor, currency: parsed.currency }
    else moneyErrors.push({ column: entry.column, reason: parsed.reason })
  }
  return { values, original, results, quarantined, money, moneyErrors }
}
