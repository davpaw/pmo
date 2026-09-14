/**
 * Catalog cost relations and quote calculator.
 *
 * Money is represented in minor units (for example cents) so a quote never
 * accumulates floating-point errors. A relationship is additive: a course can
 * carry tuition, lab, materials, technology, and discount relationships at
 * once. Finance owns the resulting bill, payment, aid, tax, and ledger work.
 */

export const COST_TARGET_TYPES = Object.freeze([
  'catalog', 'academic_plan', 'course', 'section', 'term',
])

export const COST_CATEGORIES = Object.freeze([
  'tuition', 'mandatory_fee', 'lab_fee', 'materials_fee', 'technology_fee',
  'clinical_fee', 'discount', 'other',
])

export const CONDITION_OPERATORS = Object.freeze([
  'equals', 'not_equals', 'in', 'not_in', 'exists', 'not_exists',
  'greater_than_or_equal', 'less_than_or_equal',
])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const asArray = (value) => Array.isArray(value) ? value : [value]
const normalizeDate = (value) => value ? new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`) : null
const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.valueOf())
const TARGET_CONTEXT_KEYS = Object.freeze({
  catalog: 'catalog',
  academic_plan: 'academicPlan',
  course: 'course',
  section: 'section',
  term: 'term',
})

const compareValues = (left, right) => {
  if (typeof left === 'number' && typeof right === 'number') return [left, right]
  return [String(left), String(right)]
}

/** Resolve a declared fact path without evaluating arbitrary code. */
export const getQuoteFact = (context = {}, path = '') => {
  const parts = String(path).split('.').filter(Boolean)
  let current = context
  for (const part of parts) {
    if (!isObject(current) && !Array.isArray(current)) return undefined
    if (!Object.prototype.hasOwnProperty.call(current, part)) return undefined
    current = current[part]
  }
  return current
}

/** Evaluate a single declarative condition against quote facts. */
export const conditionMatches = (condition = {}, context = {}) => {
  const actual = getQuoteFact(context, condition.fact)
  const expected = condition.value
  const operator = condition.operator || 'equals'

  if (!CONDITION_OPERATORS.includes(operator)) return false
  if (operator === 'exists') return actual !== undefined && actual !== null && actual !== ''
  if (operator === 'not_exists') return actual === undefined || actual === null || actual === ''
  if (operator === 'in') return asArray(expected).includes(actual)
  if (operator === 'not_in') return !asArray(expected).includes(actual)

  if (actual === undefined || actual === null) return false
  const [left, right] = compareValues(actual, expected)
  if (operator === 'equals') return left === right
  if (operator === 'not_equals') return left !== right
  if (operator === 'greater_than_or_equal') return left >= right
  if (operator === 'less_than_or_equal') return left <= right
  return false
}

/** A relation is active when the quote date is inside its effective window. */
export const isCostRelationEffective = (relation = {}, at = new Date()) => {
  const quoteDate = at instanceof Date ? at : normalizeDate(at)
  const from = normalizeDate(relation.effectiveFrom)
  const to = normalizeDate(relation.effectiveTo)
  if (!quoteDate || Number.isNaN(quoteDate.valueOf()) || !from || Number.isNaN(from.valueOf())) return false
  return quoteDate >= from && (!to || quoteDate <= to)
}

export const matchesCostTarget = (relation = {}, context = {}) => {
  const target = relation.target || {}
  if (!COST_TARGET_TYPES.includes(target.type)) return false
  if (target.type === 'catalog') return true
  const entity = context[TARGET_CONTEXT_KEYS[target.type]]
  return Boolean(entity && target.id && entity.id === target.id)
}

export const matchesCostRelation = (relation = {}, context = {}, at = new Date()) =>
  relation.status === 'published'
  && isCostRelationEffective(relation, at)
  && matchesCostTarget(relation, context)
  && (relation.conditions || []).every((condition) => conditionMatches(condition, context))

/**
 * Return data-quality errors before an author publishes a relation. This is
 * intentionally usable by spreadsheet/API import and Catalog Studio alike.
 */
export const validateCostRelation = (relation = {}) => {
  const errors = []
  if (!relation.id) errors.push('id is required')
  if (!COST_TARGET_TYPES.includes(relation.target?.type)) errors.push('target.type is invalid')
  if (relation.target?.type !== 'catalog' && !relation.target?.id) errors.push('target.id is required for this target type')
  if (!COST_CATEGORIES.includes(relation.category)) errors.push('category is invalid')
  if (!relation.label) errors.push('label is required')
  if (!relation.currency || !/^[A-Z]{3}$/.test(relation.currency)) errors.push('currency must be a three-letter ISO code')
  if (!isValidDate(normalizeDate(relation.effectiveFrom))) errors.push('effectiveFrom is required and must be an ISO date')
  if (relation.effectiveTo && !isValidDate(normalizeDate(relation.effectiveTo))) errors.push('effectiveTo must be an ISO date')
  if (relation.effectiveFrom && relation.effectiveTo && normalizeDate(relation.effectiveFrom) > normalizeDate(relation.effectiveTo)) {
    errors.push('effectiveTo must be on or after effectiveFrom')
  }
  if (relation.status && !['draft', 'published', 'retired'].includes(relation.status)) errors.push('status is invalid')

  const calculation = relation.calculation || {}
  if (!['flat', 'per_credit', 'percentage_of_subtotal', 'metadata_amount', 'metadata_per_credit'].includes(calculation.kind)) errors.push('calculation.kind is invalid')
  if (calculation.kind === 'percentage_of_subtotal') {
    if (!Number.isInteger(calculation.rateBasisPoints)) errors.push('percentage calculation requires integer rateBasisPoints')
  } else if (['metadata_amount', 'metadata_per_credit'].includes(calculation.kind)) {
    if (!/^((course|section)\.metadata\.)[a-zA-Z0-9_.-]+$/.test(String(calculation.fact || ''))) errors.push('metadata calculation requires a course.metadata or section.metadata fact')
  } else if (!Number.isInteger(calculation.amountMinor)) {
    errors.push('flat and per_credit calculations require integer amountMinor')
  }
  if ((relation.conditions || []).some((condition) => !condition.fact || !CONDITION_OPERATORS.includes(condition.operator || 'equals'))) {
    errors.push('conditions must use a fact and supported operator')
  }
  return errors
}

const getCalculationAmount = (relation, context, subtotalMinor) => {
  const calculation = relation.calculation
  if (calculation.kind === 'flat') return calculation.amountMinor
  if (calculation.kind === 'per_credit') return calculation.amountMinor * Number(context.course?.credits || 0)
  if (calculation.kind === 'metadata_amount') return Number(getQuoteFact(context, calculation.fact) || 0)
  if (calculation.kind === 'metadata_per_credit') return Number(getQuoteFact(context, calculation.fact) || 0) * Number(context.course?.credits || 0)
  // Basis points: 500 equals five percent. Financial rounding happens once,
  // at the minor-unit boundary, rather than through decimal currency values.
  return Math.round(subtotalMinor * calculation.rateBasisPoints / 10_000)
}

const toEvaluation = (relation, context, at) => {
  const reasons = []
  if (relation.status !== 'published') reasons.push('not published')
  if (!isCostRelationEffective(relation, at)) reasons.push('outside effective date range')
  if (!matchesCostTarget(relation, context)) reasons.push('target does not match selected offering')
  if (relation.calculation?.kind === 'metadata_per_credit' && context.course?.pricingBasis && context.course.pricingBasis !== 'credit_hour') {
    reasons.push('course pricing basis does not use per-credit charges')
  }
  const failedConditions = (relation.conditions || []).filter((condition) => !conditionMatches(condition, context))
  if (failedConditions.length) reasons.push(`${failedConditions.length} eligibility condition did not match`)
  return { relationId: relation.id, applied: reasons.length === 0, reasons }
}

/**
 * Produce an estimate for one selected course/section. The calculator accepts
 * an academicPlan object to support major/minor-specific costs. Consumers can
 * pass a student context but should never persist it in catalog data.
 */
export const calculateCatalogCostEstimate = ({
  relations = [],
  course,
  section,
  term,
  academicPlan,
  student,
  at = new Date(),
} = {}) => {
  const context = { course, section, term, academicPlan, student }
  const errors = relations.flatMap((relation) => validateCostRelation(relation).map((message) => ({ relationId: relation.id, message })))
  if (errors.length) {
    return { currency: null, lineItems: [], subtotalMinor: 0, totalMinor: 0, evaluations: [], errors }
  }

  const currencies = new Set(relations.map((relation) => relation.currency))
  if (currencies.size > 1) {
    return {
      currency: null,
      lineItems: [],
      subtotalMinor: 0,
      totalMinor: 0,
      evaluations: [],
      errors: [{ message: 'a cost estimate cannot combine currencies' }],
    }
  }

  const evaluations = relations.map((relation) => toEvaluation(relation, context, at))
  const applied = relations.filter((relation, index) => evaluations[index].applied)
  const directRelations = applied.filter((relation) => relation.calculation.kind !== 'percentage_of_subtotal')
  const percentageRelations = applied.filter((relation) => relation.calculation.kind === 'percentage_of_subtotal')
  const directItems = directRelations.map((relation) => ({
    relationId: relation.id,
    category: relation.category,
    label: relation.label,
    target: relation.target,
    amountMinor: getCalculationAmount(relation, context, 0),
    calculation: relation.calculation,
    effectiveFrom: relation.effectiveFrom,
    effectiveTo: relation.effectiveTo || null,
  }))
  const subtotalMinor = directItems.reduce((total, item) => total + item.amountMinor, 0)
  const percentageItems = percentageRelations.map((relation) => ({
    relationId: relation.id,
    category: relation.category,
    label: relation.label,
    target: relation.target,
    amountMinor: getCalculationAmount(relation, context, subtotalMinor),
    calculation: relation.calculation,
    effectiveFrom: relation.effectiveFrom,
    effectiveTo: relation.effectiveTo || null,
  }))
  const lineItems = [...directItems, ...percentageItems]

  return {
    currency: currencies.values().next().value || null,
    lineItems,
    subtotalMinor,
    totalMinor: lineItems.reduce((total, item) => total + item.amountMinor, 0),
    evaluations,
    errors: [],
  }
}

export const formatMoney = (amountMinor = 0, currency = 'USD', locale = 'en-US') =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amountMinor / 100)

/** Sum explainable estimates across a planned schedule without duplicating shared term or plan costs. */
export const calculateCatalogEducationCostEstimate = ({ selections = [], relations = [], academicPlan, student, term, at = new Date() } = {}) => {
  const sharedTargets = new Set(['catalog', 'academic_plan', 'term'])
  const estimates = selections.map(({ course, section }, index) => calculateCatalogCostEstimate({
    relations: index === 0 ? relations : relations.filter((relation) => !sharedTargets.has(relation.target?.type)),
    course, section, academicPlan, student, term, at,
  }))
  const errors = estimates.flatMap((estimate, index) => estimate.errors.map((error) => ({ selectionIndex: index, ...error })))
  const currencies = new Set(estimates.map((estimate) => estimate.currency).filter(Boolean))
  if (currencies.size > 1) errors.push({ message: 'education estimate cannot combine currencies' })
  return {
    currency: currencies.values().next().value || null,
    selections: estimates.map((estimate, index) => ({ selectionIndex: index, ...estimate })),
    lineItems: estimates.flatMap((estimate, index) => estimate.lineItems.map((item) => ({ selectionIndex: index, ...item }))),
    totalMinor: estimates.reduce((total, estimate) => total + estimate.totalMinor, 0),
    errors,
  }
}
