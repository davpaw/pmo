/** Configurable course/section fields owned by an institution's catalog release. */
export const CLASS_METADATA_VALUE_TYPES = Object.freeze(['text', 'reference', 'list', 'number', 'money_minor', 'boolean'])
export const CLASS_METADATA_APPLIES_TO = Object.freeze(['course', 'section', 'both'])
export const CLASS_METADATA_COST_USAGE = Object.freeze(['informational', 'flat_cost', 'per_credit_cost'])
export const CLASS_PRICING_BASES = Object.freeze(['credit_hour', 'pass_fail', 'certificate', 'audit'])

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonEmpty = (value) => String(value || '').trim()

export const createClassMetadataDefinition = ({ id, label, valueType, appliesTo = 'both', costUsage = 'informational', required = false } = {}) => ({
  id: nonEmpty(id), label: nonEmpty(label), valueType: nonEmpty(valueType), appliesTo: nonEmpty(appliesTo), costUsage: nonEmpty(costUsage), required: Boolean(required),
})

export const validateClassMetadataDefinition = (definition = {}) => {
  const errors = []
  if (!definition.id) errors.push('metadata definition.id is required')
  if (!definition.label) errors.push('metadata definition.label is required')
  if (!CLASS_METADATA_VALUE_TYPES.includes(definition.valueType)) errors.push(`${definition.id || 'metadata'}: valueType is invalid`)
  if (!CLASS_METADATA_APPLIES_TO.includes(definition.appliesTo)) errors.push(`${definition.id || 'metadata'}: appliesTo is invalid`)
  if (!CLASS_METADATA_COST_USAGE.includes(definition.costUsage || 'informational')) errors.push(`${definition.id || 'metadata'}: costUsage is invalid`)
  if (definition.costUsage !== 'informational' && definition.valueType !== 'money_minor') errors.push(`${definition.id || 'metadata'}: a cost field must use money_minor`)
  return errors
}

const matchesValueType = (value, valueType) => {
  if (valueType === 'text' || valueType === 'reference') return typeof value === 'string' && Boolean(value.trim())
  if (valueType === 'list') return Array.isArray(value)
  if (valueType === 'number') return Number.isFinite(Number(value))
  if (valueType === 'money_minor') return Number.isInteger(value) && value >= 0
  if (valueType === 'boolean') return typeof value === 'boolean'
  return false
}

/** Validate one class's metadata against the release's configurable field set. */
export const validateClassMetadataValues = (values = {}, definitions = [], appliesTo = 'course') => {
  const errors = []
  if (!isObject(values)) return ['class metadata must be an object']
  const allowed = new Map(definitions.filter((definition) => definition.appliesTo === appliesTo || definition.appliesTo === 'both').map((definition) => [definition.id, definition]))
  for (const [id, value] of Object.entries(values)) {
    const definition = allowed.get(id)
    if (!definition) { errors.push(`metadata field is not defined for ${appliesTo}: ${id}`); continue }
    if (!matchesValueType(value, definition.valueType)) errors.push(`metadata value is invalid for ${id}`)
  }
  for (const definition of allowed.values()) {
    if (definition.required && values[definition.id] === undefined) errors.push(`metadata field is required: ${definition.id}`)
  }
  return errors
}
