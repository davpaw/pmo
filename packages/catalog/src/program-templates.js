/**
 * Versioned blueprints for starting a program in Catalog Studio.
 *
 * A template can be copied, but published program and ruleset identities are
 * never reused. Each copy retains its lineage so a dean can compare a draft
 * with the approved template it started from.
 */
import { createAcademicPlan, validateAcademicPlan } from './program-requirements.js'
import { validateAuditRuleTemplate } from './tiered-audit.js'

export const PROGRAM_TEMPLATE_STATES = Object.freeze(['draft', 'published', 'retired'])

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const slug = (value = '') => text(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const createProgramTemplate = ({
  id, title, academicPlan, ruleTemplates = [], description = '', createdBy = 'catalog_admin', createdAt = new Date().toISOString(),
} = {}) => ({
  id: text(id) || `program-template-${slug(title || academicPlan?.title || 'draft')}`,
  title: text(title),
  description: text(description),
  state: 'draft',
  version: 1,
  academicPlan: clone(academicPlan || {}),
  ruleTemplates: clone(ruleTemplates),
  createdBy: text(createdBy),
  createdAt,
})

export const validateProgramTemplate = (template = {}) => {
  const errors = []
  if (!text(template.id)) errors.push('id is required')
  if (!text(template.title)) errors.push('title is required')
  if (!PROGRAM_TEMPLATE_STATES.includes(template.state || 'draft')) errors.push('state is invalid')
  if (!Number.isInteger(template.version) || template.version < 1) errors.push('version must be a positive integer')
  errors.push(...validateAcademicPlan(template.academicPlan).map((error) => `academicPlan: ${error}`))
  errors.push(...(template.ruleTemplates || []).flatMap((ruleTemplate) => validateAuditRuleTemplate(ruleTemplate)
    .map((error) => `${ruleTemplate.id || 'ruleTemplate'}: ${error}`)))
  return errors
}

/** Publish a valid, reusable program blueprint. */
export const publishProgramTemplate = (template, { publishedBy = 'catalog_admin', publishedAt = new Date().toISOString() } = {}) => {
  const candidate = { ...clone(template), state: 'published' }
  const errors = validateProgramTemplate(candidate)
  return errors.length ? { template: null, errors } : {
    template: { ...candidate, publishedBy: text(publishedBy), publishedAt }, errors: [],
  }
}

/**
 * Copy a published template into a new program/rules draft. Rule templates
 * scoped to the source program are rebound to the copied academic-plan ID.
 */
export const copyProgramTemplate = ({
  template, academicPlanId, title, programId, catalogReleaseId, copiedBy = 'catalog_admin', copiedAt = new Date().toISOString(),
} = {}) => {
  if (template?.state !== 'published') return { draft: null, errors: ['only a published program template may be copied'] }
  const sourcePlan = template.academicPlan || {}
  const nextPlanId = text(academicPlanId)
  const nextProgramId = text(programId)
  const nextCatalogReleaseId = text(catalogReleaseId)
  if (!nextPlanId || !nextProgramId || !nextCatalogReleaseId) {
    return { draft: null, errors: ['academicPlanId, programId, and catalogReleaseId are required'] }
  }
  const academicPlan = createAcademicPlan({
    ...clone(sourcePlan), id: nextPlanId, title: text(title) || sourcePlan.title, programId: nextProgramId, catalogReleaseId: nextCatalogReleaseId,
    extensions: {
      ...(sourcePlan.extensions || {}),
      templateLineage: { templateId: template.id, templateVersion: template.version, copiedAt, copiedBy: text(copiedBy) },
    },
  })
  const ruleTemplates = (template.ruleTemplates || []).map((ruleTemplate) => ({
    ...clone(ruleTemplate),
    id: `${slug(nextPlanId)}-${slug(ruleTemplate.id)}`,
    scope: ruleTemplate.scope?.kind === 'academic_plan'
      ? { ...ruleTemplate.scope, academicPlanId: nextPlanId }
      : clone(ruleTemplate.scope),
  }))
  const errors = [
    ...validateAcademicPlan(academicPlan),
    ...ruleTemplates.flatMap((ruleTemplate) => validateAuditRuleTemplate(ruleTemplate).map((error) => `${ruleTemplate.id}: ${error}`)),
  ]
  return errors.length ? { draft: null, errors } : {
    draft: {
      id: `program-draft-${slug(nextPlanId)}`,
      state: 'draft',
      academicPlan,
      ruleTemplates,
      lineage: { templateId: template.id, templateVersion: template.version, copiedAt, copiedBy: text(copiedBy) },
    },
    errors: [],
  }
}
