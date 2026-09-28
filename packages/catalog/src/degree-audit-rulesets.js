import { validateAcademicPlan } from './program-requirements.js'
import { runTieredDegreeAudit, validateAuditRuleTemplate } from './tiered-audit.js'

export const DEGREE_AUDIT_RULESET_VERSION = '2026-09-14.degree-audit-ruleset.v1'
export const DEGREE_AUDIT_ARCHIVE_VERSION = '2026-09-14.degree-audit-archive.v1'
export const DEGREE_AUDIT_RULESET_STATES = Object.freeze(['draft', 'locked', 'retired'])
export const DEGREE_AUDIT_ARCHIVE_STORAGE_KEY = 'highered-degree-audit-archives-v1'

const clone = (value) => JSON.parse(JSON.stringify(value))
const freezeDeep = (value) => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(freezeDeep)
  return Object.freeze(value)
}
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}
const fnv1a = (text) => {
  let hash = 0x811c9dc5
  for (const character of text) { hash ^= character.charCodeAt(0); hash = Math.imul(hash, 0x01000193) }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`
}
const payload = (ruleset = {}) => ({
  id: ruleset.id, version: ruleset.version, title: ruleset.title, institutionId: ruleset.institutionId,
  catalogReleaseId: ruleset.catalogReleaseId, catalogReleaseSnapshot: ruleset.catalogReleaseSnapshot, academicPlans: ruleset.academicPlans,
  ruleTemplates: ruleset.ruleTemplates, metadata: ruleset.metadata,
  ...(ruleset.effectiveFrom ? { effectiveFrom: ruleset.effectiveFrom } : {}),
  ...(ruleset.effectiveTo ? { effectiveTo: ruleset.effectiveTo } : {}),
})
const event = (ruleset, type, actor, at, detail) => ({ id: `ruleset-event-${(ruleset.audit || []).length + 1}`, type, actor, at, detail })

export const calculateDegreeAuditRulesetHash = (ruleset) => fnv1a(stable(payload(ruleset)))

export const createDegreeAuditRuleset = ({
  id, title, institutionId, catalogReleaseId, catalogReleaseSnapshot, academicPlans = [], ruleTemplates = [], metadata = {},
  effectiveFrom = null, effectiveTo = null, createdBy = 'catalog_admin', createdAt = new Date().toISOString(),
} = {}) => ({
  id: String(id || '').trim(),
  schemaVersion: DEGREE_AUDIT_RULESET_VERSION,
  version: 1,
  state: 'draft',
  title: String(title || '').trim(),
  institutionId: String(institutionId || '').trim(),
  catalogReleaseId: String(catalogReleaseId || '').trim(),
  catalogReleaseSnapshot: catalogReleaseSnapshot ? clone(catalogReleaseSnapshot) : null,
  academicPlans: clone(academicPlans),
  ruleTemplates: clone(ruleTemplates),
  metadata: clone(metadata),
  effectiveFrom: effectiveFrom || null,
  effectiveTo: effectiveTo || null,
  createdAt, createdBy,
  updatedAt: createdAt,
  audit: [{ id: 'ruleset-event-1', type: 'ruleset_created', actor: createdBy, at: createdAt, detail: 'Degree Audit ruleset created.' }],
})

export const validateDegreeAuditRuleset = (ruleset = {}) => {
  const errors = []
  if (!ruleset.id) errors.push('ruleset.id is required')
  if (ruleset.schemaVersion !== DEGREE_AUDIT_RULESET_VERSION) errors.push('unsupported Degree Audit ruleset version')
  if (!Number.isInteger(ruleset.version) || ruleset.version < 1) errors.push('ruleset.version must be a positive integer')
  if (!DEGREE_AUDIT_RULESET_STATES.includes(ruleset.state)) errors.push('ruleset.state is invalid')
  if (!ruleset.title) errors.push('ruleset.title is required')
  if (!ruleset.institutionId) errors.push('ruleset.institutionId is required')
  if (!ruleset.catalogReleaseId) errors.push('ruleset.catalogReleaseId is required')
  if (!ruleset.catalogReleaseSnapshot || typeof ruleset.catalogReleaseSnapshot !== 'object') errors.push('ruleset.catalogReleaseSnapshot is required')
  if (ruleset.catalogReleaseSnapshot?.id !== ruleset.catalogReleaseId) errors.push('catalogReleaseSnapshot.id must match ruleset.catalogReleaseId')
  if (ruleset.catalogReleaseSnapshot?.status !== 'published') errors.push('catalogReleaseSnapshot must be a published catalog release')
  if (!Array.isArray(ruleset.catalogReleaseSnapshot?.courses)) errors.push('catalogReleaseSnapshot.courses must be an array')
  if (!Array.isArray(ruleset.academicPlans) || !ruleset.academicPlans.length) errors.push('ruleset.academicPlans must contain at least one plan')
  if (!Array.isArray(ruleset.ruleTemplates)) errors.push('ruleset.ruleTemplates must be an array')
  const from = ruleset.effectiveFrom ? new Date(ruleset.effectiveFrom) : null
  const to = ruleset.effectiveTo ? new Date(ruleset.effectiveTo) : null
  if (from && Number.isNaN(from.valueOf())) errors.push('ruleset.effectiveFrom must be a valid ISO date or instant')
  if (to && Number.isNaN(to.valueOf())) errors.push('ruleset.effectiveTo must be a valid ISO date or instant')
  if (from && to && !Number.isNaN(from.valueOf()) && !Number.isNaN(to.valueOf()) && to < from) errors.push('ruleset.effectiveTo must be on or after effectiveFrom')
  errors.push(...(ruleset.academicPlans || []).flatMap((plan) => validateAcademicPlan(plan).map((error) => `${plan.id || 'academicPlan'}: ${error}`)))
  errors.push(...(ruleset.ruleTemplates || []).flatMap((template) => validateAuditRuleTemplate(template).map((error) => `${template.id || 'template'}: ${error}`)))
  if (ruleset.state === 'locked' && ruleset.integrityHash !== calculateDegreeAuditRulesetHash(ruleset)) errors.push('locked ruleset integrity hash does not match its payload')
  return errors
}

/** Lock a validated ruleset into an immutable versioned snapshot. */
export const lockDegreeAuditRuleset = (ruleset, { actor = 'catalog_admin', at = new Date().toISOString() } = {}) => {
  if (ruleset?.state !== 'draft') return { ruleset: null, errors: ['only a draft ruleset may be locked'] }
  const errors = validateDegreeAuditRuleset(ruleset)
  if (errors.length) return { ruleset: null, errors }
  const locked = {
    ...clone(ruleset), state: 'locked', lockedAt: at, lockedBy: actor, updatedAt: at,
    integrityHash: calculateDegreeAuditRulesetHash(ruleset),
  }
  locked.audit = [...locked.audit, event(locked, 'ruleset_locked', actor, at, `Locked ruleset version ${locked.version}.`)]
  return { ruleset: freezeDeep(locked), errors: [] }
}

/** A locked policy is never edited; a revision starts a new draft version. */
export const createDegreeAuditRulesetRevision = (ruleset, { actor = 'catalog_admin', at = new Date().toISOString(), changes = {} } = {}) => {
  if (ruleset?.state !== 'locked') return { ruleset: null, errors: ['only a locked ruleset may be revised'] }
  const revision = {
    ...clone(ruleset), ...clone(changes), state: 'draft', version: ruleset.version + 1,
    parentRulesetId: ruleset.id, parentVersion: ruleset.version,
    integrityHash: undefined, lockedAt: undefined, lockedBy: undefined,
    createdAt: at, createdBy: actor, updatedAt: at,
  }
  revision.audit = [...clone(ruleset.audit || []), event(revision, 'ruleset_revised', actor, at, `Created draft version ${revision.version} from locked version ${ruleset.version}.`)]
  return { ruleset: revision, errors: [] }
}

/** Export the full locked policy and metadata required for future re-audit. */
export const exportDegreeAuditRulesetArchive = (ruleset, { exportedBy = 'catalog_admin', exportedAt = new Date().toISOString() } = {}) => {
  if (ruleset?.state !== 'locked') return { archive: null, errors: ['only a locked ruleset may be exported'] }
  const errors = validateDegreeAuditRuleset(ruleset)
  if (errors.length) return { archive: null, errors }
  const archive = {
    schemaVersion: DEGREE_AUDIT_ARCHIVE_VERSION,
    exportedAt, exportedBy,
    ruleset: clone(ruleset),
    integrityHash: ruleset.integrityHash,
  }
  return { archive, errors: [] }
}

/** Recover and verify an archive before using it in a historical audit request. */
export const recoverDegreeAuditRulesetArchive = (archive = {}) => {
  if (archive.schemaVersion !== DEGREE_AUDIT_ARCHIVE_VERSION) return { ruleset: null, errors: ['unsupported Degree Audit archive version'] }
  if (!archive.ruleset || archive.integrityHash !== calculateDegreeAuditRulesetHash(archive.ruleset)) return { ruleset: null, errors: ['archive integrity verification failed'] }
  const errors = validateDegreeAuditRuleset(archive.ruleset)
  return errors.length ? { ruleset: null, errors } : { ruleset: freezeDeep(clone(archive.ruleset)), errors: [] }
}

/** Re-run a historical request using only the recovered ruleset snapshot. */
export const runHistoricalDegreeAudit = ({ archive, attempts = [], auditedAt = new Date().toISOString() } = {}) => {
  const recovered = recoverDegreeAuditRulesetArchive(archive)
  if (recovered.errors.length) return { audit: null, rulesetMetadata: null, errors: recovered.errors }
  const audit = runTieredDegreeAudit({
    academicPlans: recovered.ruleset.academicPlans,
    ruleTemplates: recovered.ruleset.ruleTemplates,
    attempts, catalogCourses: recovered.ruleset.catalogReleaseSnapshot.courses, auditedAt,
  })
  return {
    audit,
    rulesetMetadata: {
      id: recovered.ruleset.id, version: recovered.ruleset.version, title: recovered.ruleset.title,
      catalogReleaseId: recovered.ruleset.catalogReleaseId, lockedAt: recovered.ruleset.lockedAt,
      integrityHash: recovered.ruleset.integrityHash,
    },
    catalogReleaseMetadata: {
      id: recovered.ruleset.catalogReleaseSnapshot.id,
      title: recovered.ruleset.catalogReleaseSnapshot.title || null,
      effectiveFrom: recovered.ruleset.catalogReleaseSnapshot.effectiveFrom || null,
      effectiveTo: recovered.ruleset.catalogReleaseSnapshot.effectiveTo || null,
      publishedAt: recovered.ruleset.catalogReleaseSnapshot.publishedAt || null,
    },
    errors: audit.errors,
  }
}

/**
 * Browser-prototype archive repository. The interface is intentionally small
 * so production can replace local storage with an institution-controlled
 * immutable archive service without changing audit callers.
 */
export const createBrowserDegreeAuditArchiveStore = (
  storage = globalThis.localStorage,
  key = DEGREE_AUDIT_ARCHIVE_STORAGE_KEY,
) => ({
  loadAll() {
    try {
      const values = JSON.parse(storage?.getItem(key) || '[]')
      return Array.isArray(values) ? values.filter((archive) => !recoverDegreeAuditRulesetArchive(archive).errors.length) : []
    } catch { return [] }
  },
  save(archive) {
    const recovered = recoverDegreeAuditRulesetArchive(archive)
    if (recovered.errors.length) return { archive: null, errors: recovered.errors }
    const existing = this.loadAll()
    const match = existing.find((item) => item.ruleset.id === archive.ruleset.id && item.ruleset.version === archive.ruleset.version)
    if (match && match.integrityHash !== archive.integrityHash) return { archive: null, errors: ['an archive already exists for this ruleset version with a different integrity hash'] }
    if (match) return { archive: match, errors: [] }
    try { storage?.setItem(key, JSON.stringify([...existing, clone(archive)])) } catch { return { archive: null, errors: ['archive store could not persist this ruleset'] } }
    return { archive, errors: [] }
  },
  get(rulesetId, version) {
    const archive = this.loadAll().find((item) => item.ruleset.id === rulesetId && item.ruleset.version === version)
    return archive ? recoverDegreeAuditRulesetArchive(archive) : { ruleset: null, errors: ['ruleset archive was not found'] }
  },
  listMetadata() {
    return this.loadAll().map((archive) => ({
      rulesetId: archive.ruleset.id, version: archive.ruleset.version, title: archive.ruleset.title,
      catalogReleaseId: archive.ruleset.catalogReleaseId, lockedAt: archive.ruleset.lockedAt,
      integrityHash: archive.integrityHash, exportedAt: archive.exportedAt,
    })).sort((left, right) => left.rulesetId.localeCompare(right.rulesetId) || right.version - left.version)
  },
})
