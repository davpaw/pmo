/**
 * Versioned academic catalog releases.
 *
 * A release is the institution's editable academic source of truth. Student
 * planning reads a published snapshot; it never reads a moving draft. The
 * `extensions` fields provide a namespaced escape hatch for local program or
 * vendor metadata without changing the standard course and section shape.
 */
export const CATALOG_RELEASE_VERSION = '2026-09-13.catalog-release.v1'
export const CATALOG_RELEASE_STATES = Object.freeze(['draft', 'in_review', 'published', 'superseded', 'retired'])
import { CATALOG_ADMIN_ROLE } from './roles.js'
import { DESCRIPTION_FORMATS, normaliseSourceLanguage } from '../../../src/contracts/catalog-browse.js'
import { CLASS_PRICING_BASES, validateClassMetadataDefinition, validateClassMetadataValues } from './class-metadata.js'

const clone = (value) => JSON.parse(JSON.stringify(value))
const freeze = (value) => Object.freeze(value)
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const utcDate = (value) => value ? new Date(`${String(value).slice(0, 10)}T00:00:00.000Z`) : null
const validDate = (value) => value instanceof Date && !Number.isNaN(value.valueOf())
const immutableRelease = (release) => freeze({
  ...release,
  courses: freeze(release.courses.map((course) => freeze({
    ...course,
    sections: freeze(course.sections.map((section) => freeze({ ...section, meetings: freeze([...section.meetings]) }))),
  }))),
})

export const createCatalogRelease = ({
  id,
  title,
  termId,
  effectiveFrom,
  effectiveTo = null,
  locale = 'en-US',
  createdBy,
  createdAt = new Date().toISOString(),
  extensions = {},
  classMetadataDefinitions = [],
} = {}) => ({
  id: id || `catalog-release-${String(termId || 'draft').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  schemaVersion: CATALOG_RELEASE_VERSION,
  title: String(title || '').trim(),
  termId: String(termId || '').trim(),
  effectiveFrom: String(effectiveFrom || '').slice(0, 10),
  effectiveTo: effectiveTo ? String(effectiveTo).slice(0, 10) : null,
  locale,
  status: 'draft',
  createdBy: String(createdBy || '').trim(),
  createdAt,
  updatedAt: createdAt,
  courses: [],
  classMetadataDefinitions: clone(classMetadataDefinitions),
  extensions: isObject(extensions) ? clone(extensions) : {},
  audit: [{ type: 'release_created', actor: String(createdBy || 'system'), at: createdAt }],
})

export const validateCatalogCourse = (course = {}) => {
  const errors = []
  if (!course.id) errors.push('course.id is required')
  if (!course.code) errors.push('course.code is required')
  if (!course.title) errors.push('course.title is required')
  if (!Number.isFinite(Number(course.credits)) || Number(course.credits) < 0) errors.push('course.credits must be zero or greater')
  if (course.sections !== undefined && !Array.isArray(course.sections)) errors.push('course.sections must be an array')
  if (course.extensions !== undefined && !isObject(course.extensions)) errors.push('course.extensions must be an object')
  if (course.metadata !== undefined && !isObject(course.metadata)) errors.push('course.metadata must be an object')
  if (course.description !== undefined && typeof course.description !== 'string') errors.push('course.description must be text')
  if (course.descriptionFormat !== undefined && !DESCRIPTION_FORMATS.includes(course.descriptionFormat)) errors.push('course.descriptionFormat must be plain_text or markdown when stated')
  if (course.descriptionFormat !== undefined && !course.description) errors.push('course.descriptionFormat needs a description')
  if (course.descriptionLanguage !== undefined && !normaliseSourceLanguage(course.descriptionLanguage)) errors.push('course.descriptionLanguage must be a language tag when stated')
  if (course.pricingBasis !== undefined && !CLASS_PRICING_BASES.includes(course.pricingBasis)) errors.push('course.pricingBasis is invalid')
  return errors
}

export const validateCatalogSection = (section = {}) => {
  const errors = []
  if (!section.id) errors.push('section.id is required')
  if (!section.code) errors.push('section.code is required')
  if (section.capacity !== undefined && (!Number.isInteger(section.capacity) || section.capacity < 0)) errors.push('section.capacity must be a non-negative integer')
  if (section.meetings !== undefined && !Array.isArray(section.meetings)) errors.push('section.meetings must be an array')
  if (section.extensions !== undefined && !isObject(section.extensions)) errors.push('section.extensions must be an object')
  if (section.metadata !== undefined && !isObject(section.metadata)) errors.push('section.metadata must be an object')
  return errors
}

export const validateCatalogRelease = (release = {}) => {
  const errors = []
  if (!release.id) errors.push('release.id is required')
  if (release.schemaVersion !== CATALOG_RELEASE_VERSION) errors.push('unsupported catalog release version')
  if (!release.title) errors.push('release.title is required')
  if (!release.termId) errors.push('release.termId is required')
  if (!validDate(utcDate(release.effectiveFrom))) errors.push('release.effectiveFrom is required and must be an ISO date')
  if (release.effectiveTo && !validDate(utcDate(release.effectiveTo))) errors.push('release.effectiveTo must be an ISO date')
  if (release.effectiveFrom && release.effectiveTo && utcDate(release.effectiveFrom) > utcDate(release.effectiveTo)) errors.push('release.effectiveTo must be on or after effectiveFrom')
  if (!CATALOG_RELEASE_STATES.includes(release.status)) errors.push('release.status is invalid')
  if (!Array.isArray(release.courses)) errors.push('release.courses must be an array')
  if (!Array.isArray(release.classMetadataDefinitions)) errors.push('release.classMetadataDefinitions must be an array')
  const metadataIds = new Set()
  for (const definition of release.classMetadataDefinitions || []) {
    errors.push(...validateClassMetadataDefinition(definition))
    if (metadataIds.has(definition.id)) errors.push(`duplicate metadata definition.id: ${definition.id}`)
    metadataIds.add(definition.id)
  }
  const codes = new Set()
  const ids = new Set()
  for (const course of release.courses || []) {
    errors.push(...validateCatalogCourse(course))
    errors.push(...validateClassMetadataValues(course.metadata || {}, release.classMetadataDefinitions || [], 'course').map((error) => `${course.code || course.id}: ${error}`))
    if (ids.has(course.id)) errors.push(`duplicate course.id: ${course.id}`)
    if (codes.has(course.code)) errors.push(`duplicate course.code: ${course.code}`)
    ids.add(course.id); codes.add(course.code)
    const sectionIds = new Set()
    for (const section of course.sections || []) {
      errors.push(...validateCatalogSection(section).map((error) => `${course.code}: ${error}`))
      errors.push(...validateClassMetadataValues(section.metadata || {}, release.classMetadataDefinitions || [], 'section').map((error) => `${course.code}: ${error}`))
      if (sectionIds.has(section.id)) errors.push(`${course.code}: duplicate section.id: ${section.id}`)
      sectionIds.add(section.id)
    }
  }
  return errors
}

const changed = (release, { actor, at, type, detail, courses }) => ({
  ...release,
  courses: courses || release.courses,
  updatedAt: at,
  audit: [...(release.audit || []), { type, actor, at, detail }],
})

const canEdit = (release) => release?.status === 'draft' || release?.status === 'in_review'

/** Upsert a standard course definition while the release is still editable. */
export const upsertCatalogCourse = (release, course, { actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString() } = {}) => {
  if (!canEdit(release)) return { release: null, errors: ['only draft or in_review releases may be edited'] }
  const normalized = {
    ...clone(course || {}), id: String(course?.id || '').trim(), code: String(course?.code || '').trim(), title: String(course?.title || '').trim(),
    credits: Number(course?.credits), pricingBasis: course?.pricingBasis || 'credit_hour', sections: clone(course?.sections || []), extensions: clone(course?.extensions || {}), metadata: clone(course?.metadata || {}),
  }
  const errors = [
    ...validateCatalogCourse(normalized),
    ...validateClassMetadataValues(normalized.metadata, release.classMetadataDefinitions || [], 'course'),
    ...normalized.sections.flatMap((section) => validateClassMetadataValues(section.metadata || {}, release.classMetadataDefinitions || [], 'section').map((error) => `${normalized.code}: ${error}`)),
  ]
  if (errors.length) return { release: null, errors }
  const duplicate = release.courses.find((item) => item.id !== normalized.id && item.code === normalized.code)
  if (duplicate) return { release: null, errors: [`duplicate course.code: ${normalized.code}`] }
  const courses = [...release.courses.filter((item) => item.id !== normalized.id), normalized]
  return { release: changed(release, { actor, at, type: 'course_upserted', detail: normalized.code, courses }), errors: [] }
}

/** Add or revise one institution-configured class field while a release is editable. */
export const upsertClassMetadataDefinition = (release, definition, { actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString() } = {}) => {
  if (!canEdit(release)) return { release: null, errors: ['only draft or in_review releases may be edited'] }
  const normalized = {
    id: String(definition?.id || '').trim(), label: String(definition?.label || '').trim(),
    valueType: definition?.valueType, appliesTo: definition?.appliesTo || 'both', costUsage: definition?.costUsage || 'informational', required: Boolean(definition?.required),
  }
  const errors = validateClassMetadataDefinition(normalized)
  if (errors.length) return { release: null, errors }
  const classMetadataDefinitions = [...(release.classMetadataDefinitions || []).filter((item) => item.id !== normalized.id), normalized]
  return { release: { ...changed(release, { actor, at, type: 'class_metadata_definition_upserted', detail: normalized.id }), classMetadataDefinitions }, errors: [] }
}

/** Add or revise a section under an existing course without changing the course definition. */
export const upsertCatalogSection = (release, courseId, section, { actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString() } = {}) => {
  if (!canEdit(release)) return { release: null, errors: ['only draft or in_review releases may be edited'] }
  const errors = [...validateCatalogSection(section), ...validateClassMetadataValues(section.metadata || {}, release.classMetadataDefinitions || [], 'section')]
  const course = release.courses.find((item) => item.id === courseId)
  if (!course) errors.push('courseId was not found in this release')
  if (errors.length) return { release: null, errors }
  const normalized = { ...clone(section), id: String(section.id).trim(), code: String(section.code).trim(), meetings: clone(section.meetings || []), extensions: clone(section.extensions || {}), metadata: clone(section.metadata || {}) }
  const duplicate = course.sections.find((item) => item.id !== normalized.id && item.code === normalized.code)
  if (duplicate) return { release: null, errors: [`duplicate section.code: ${normalized.code}`] }
  const courses = release.courses.map((item) => item.id !== courseId ? item : {
    ...item, sections: [...item.sections.filter((candidate) => candidate.id !== normalized.id), normalized],
  })
  return { release: changed(release, { actor, at, type: 'section_upserted', detail: `${course.code} ${normalized.code}`, courses }), errors: [] }
}

/**
 * Translate a reviewed flat course/section staging record. The caller must
 * attest that mapping and release review were approved; this deliberately
 * refuses raw files and unreviewed handoffs.
 */
export const applyReviewedCatalogRows = (release, {
  rows = [], review = {}, actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString(),
} = {}) => {
  if (!review.mappingApproved || !review.catalogReleaseApproved) {
    return { release: null, errors: ['mapping and catalog release review must be approved before rows are applied'] }
  }
  let next = release
  const errors = []
  for (const [index, row] of rows.entries()) {
    const course = {
      id: row.courseId || row.courseCode,
      code: row.courseCode,
      title: row.courseTitle,
      credits: Number(row.credits),
      subject: row.subject || undefined,
      description: row.description || undefined,
      descriptionFormat: row.description ? row.descriptionFormat || undefined : undefined,
      descriptionLanguage: row.description ? row.descriptionLanguage || undefined : undefined,
      extensions: row.courseExtensions || {},
      sections: next.courses.find((item) => item.id === (row.courseId || row.courseCode))?.sections || [],
    }
    const courseResult = upsertCatalogCourse(next, course, { actor, at })
    if (courseResult.errors.length) { errors.push(...courseResult.errors.map((error) => `row ${index + 1}: ${error}`)); continue }
    next = courseResult.release
    if (row.sectionId || row.sectionCode) {
      const sectionResult = upsertCatalogSection(next, course.id, {
        id: row.sectionId || row.sectionCode,
        code: row.sectionCode || row.sectionId,
        deliveryMode: row.deliveryMode || 'in_person',
        capacity: row.capacity === '' || row.capacity === undefined ? undefined : Number(row.capacity),
        meetings: row.meetings || [],
        extensions: row.sectionExtensions || {},
      }, { actor, at })
      if (sectionResult.errors.length) { errors.push(...sectionResult.errors.map((error) => `row ${index + 1}: ${error}`)); continue }
      next = sectionResult.release
    }
  }
  return errors.length ? { release: null, errors } : { release: changed(next, { actor, at, type: 'reviewed_rows_applied', detail: `${rows.length} reviewed row(s) applied.` }), errors: [] }
}

/** Publish an immutable release snapshot. Later corrections require a new release. */
export const publishCatalogRelease = (release, { actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString() } = {}) => {
  if (release?.status !== 'draft' && release?.status !== 'in_review') return { release: null, errors: ['only draft or in_review releases may be published'] }
  const errors = validateCatalogRelease(release)
  if (errors.length) return { release: null, errors }
  const published = changed(release, { actor, at, type: 'release_published', detail: 'Published immutable catalog release.' })
  return { release: immutableRelease({ ...published, status: 'published', publishedAt: at, publishedBy: actor }), errors: [] }
}
