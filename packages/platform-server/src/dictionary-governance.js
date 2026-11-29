import { resolveEntity, validateDictionary } from '../../../src/contracts/data-dictionary.js'

const text = (value) => typeof value === 'string' ? value.trim() : ''
const isoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(text(value))
  && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
const issue = (code, entityId, details = {}) => ({ code, entityId, ...details })
const gapKey = (entityId, field) => `${entityId}\u0000${field}`
const clone = (value) => JSON.parse(JSON.stringify(value))

/** Fill only metadata gaps already present in the legacy source so strict validation can continue for new fields. */
export const dictionaryForValidation = (dictionary, { legacySource = dictionary } = {}) => {
  const normalized = clone(dictionary)
  const oldEntities = new Map((legacySource?.entities || []).map((entity) => [entity.id, entity]))
  for (const entity of normalized.entities || []) {
    const old = oldEntities.get(entity.id)
    if (!old) continue
    if (entity.kind !== 'descendant' && !text(entity.owner) && !text(old.owner)) entity.owner = 'legacy-owner-to-assign'
    if (!text(entity.description) && !text(old.description)) entity.description = 'Legacy description pending review.'
    const oldAttributes = new Map((old.attributes || []).map((attribute) => [attribute.name, attribute]))
    for (const attribute of entity.attributes || []) {
      const previous = oldAttributes.get(attribute.name)
      if (!previous) continue
      if (!text(attribute.description) && !text(previous.description)) attribute.description = 'Legacy description pending review.'
      if (!text(attribute.classification) && !text(previous.classification) && typeof attribute.personalData === 'boolean') {
        attribute.classification = attribute.personalData ? 'identity' : 'public'
      }
    }
  }
  const oldExtensions = new Map((legacySource?.extensions || []).map((extension) => [extension.id, extension]))
  for (const extension of normalized.extensions || []) {
    const old = oldExtensions.get(extension.id)
    if (!old) continue
    const oldAttributes = new Map((old.attributes || []).map((attribute) => [attribute.name, attribute]))
    for (const attribute of extension.attributes || []) {
      const previous = oldAttributes.get(attribute.name)
      if (!previous) continue
      if (!text(attribute.description) && !text(previous.description)) attribute.description = 'Legacy description pending review.'
      if (!text(attribute.classification) && !text(previous.classification) && typeof attribute.personalData === 'boolean') {
        attribute.classification = attribute.personalData ? 'identity' : 'public'
      }
    }
  }
  return normalized
}

export const isValidDictionaryOrLegacyMetadata = (dictionary, options = {}) => validateDictionary(dictionaryForValidation(dictionary, options)).ok

/**
 * Check fields declared by a storage or exposure boundary against resolved dictionary attributes.
 * Old gaps are warnings only when each has an accountable owner and ISO due date.
 */
export const checkDictionaryFieldDrift = (dictionary, usages = [], { legacyGaps = [] } = {}) => {
  const legacy = new Map(legacyGaps.map((gap) => [gapKey(gap?.entityId, gap?.field), gap]))
  const errors = []
  const warnings = []
  for (const usage of usages) {
    const entityId = text(usage?.entityId)
    const field = text(usage?.field)
    if (!entityId || !field) {
      errors.push(issue('invalid-field-usage', entityId || '(unknown)', { field: field || '(missing)', location: text(usage?.location) || null }))
      continue
    }
    const resolved = resolveEntity(dictionaryForValidation(dictionary), entityId)
    if (!resolved.ok) {
      errors.push(issue('unknown-entity', entityId, { field, location: text(usage.location) || null }))
      continue
    }
    if (resolved.entity.attributes.some((attribute) => attribute.name === field)) continue
    const gap = legacy.get(gapKey(entityId, field))
    const location = text(usage.location) || null
    if (!gap) {
      errors.push(issue('undocumented-field', entityId, { field, location, message: `Field ${field} is stored or exposed for ${entityId} but has no dictionary attribute.` }))
    } else if (!text(gap.owner) || !isoDate(gap.dueDate)) {
      errors.push(issue('legacy-gap-untracked', entityId, { field, location, owner: text(gap.owner) || null, dueDate: text(gap.dueDate) || null, message: `Legacy field ${field} needs an owner and YYYY-MM-DD due date.` }))
    } else {
      warnings.push(issue('legacy-undocumented-field', entityId, { field, location, owner: text(gap.owner), dueDate: gap.dueDate, message: `Legacy field ${field} is temporarily undocumented; ${gap.owner} owns remediation by ${gap.dueDate}.` }))
    }
  }
  return { ok: errors.length === 0, errors, warnings }
}

/** Definition-only inventory for recurring governance reports; never accepts or returns record values. */
export const dictionaryGovernanceReport = (dictionary, { generatedAt = new Date().toISOString(), legacyGaps = [] } = {}) => {
  const findings = []
  const entities = Array.isArray(dictionary?.entities) ? dictionary.entities : []
  const byId = new Map(entities.map((entity) => [entity.id, entity]))
  const hasOwner = (entity, seen = new Set()) => {
    if (text(entity?.owner)) return true
    if (!text(entity?.extends) || seen.has(entity.id)) return false
    seen.add(entity.id)
    const parent = byId.get(entity.extends)
    return parent ? hasOwner(parent, seen) : false
  }
  for (const entity of entities) {
    const entityId = text(entity?.id) || '(unknown)'
    if (!hasOwner(entity)) findings.push(issue('missing-owner', entityId))
    if (!text(entity?.description)) findings.push(issue('missing-entity-description', entityId))
    for (const attribute of Array.isArray(entity?.attributes) ? entity.attributes : []) {
      const field = text(attribute?.name) || '(unknown)'
      if (!text(attribute?.description)) findings.push(issue('missing-attribute-description', entityId, { field }))
      if (!text(attribute?.classification)) findings.push(issue('missing-classification', entityId, { field }))
    }
  }
  for (const extension of Array.isArray(dictionary?.extensions) ? dictionary.extensions : []) {
    const entityId = text(extension?.target) || '(unknown)'
    for (const attribute of Array.isArray(extension?.attributes) ? extension.attributes : []) {
      const field = text(attribute?.name) || '(unknown)'
      if (!text(attribute?.description)) findings.push(issue('missing-attribute-description', entityId, { field, layer: 'extension' }))
      if (!text(attribute?.classification)) findings.push(issue('missing-classification', entityId, { field, layer: 'extension' }))
    }
  }
  for (const gap of legacyGaps) {
    const entityId = text(gap?.entityId) || '(unknown)'
    const field = text(gap?.field) || '(unknown)'
    findings.push(issue('legacy-undocumented-field', entityId, {
      field,
      owner: text(gap?.owner) || null,
      dueDate: isoDate(gap?.dueDate) ? gap.dueDate : null,
    }))
  }
  findings.sort((a, b) => `${a.entityId}:${a.field || ''}:${a.code}`.localeCompare(`${b.entityId}:${b.field || ''}:${b.code}`))
  const counts = Object.fromEntries([...new Set(findings.map((item) => item.code))].sort().map((code) => [code, findings.filter((item) => item.code === code).length]))
  return {
    generatedAt,
    dictionaryVersion: dictionary?.version ?? null,
    counts,
    findings,
  }
}
