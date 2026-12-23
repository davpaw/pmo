/**
 * Canonical catalog import staging.
 *
 * Source systems vary, but a published Catalog release must always receive the
 * same stable course shape. This adapter only stages and prepares reviewed
 * rows; it never publishes a release or treats a document/RAG index as the
 * academic source of truth.
 */
import { applyReviewedCatalogRows, createCatalogRelease } from './catalog-releases.js'
import { CATALOG_ADMIN_ROLE } from './roles.js'
import { DESCRIPTION_FORMATS, normaliseDescriptionFormat, normaliseSourceLanguage } from '../../../src/contracts/catalog-browse.js'

export const CANONICAL_CATALOG_IMPORT_VERSION = '2026-09-23.canonical-catalog-import.v1'

const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()
const unique = (items = []) => [...new Set((Array.isArray(items) ? items : [items]).map(text).filter(Boolean))]
const first = (row, keys) => keys.map((key) => row?.[key]).find((value) => value !== undefined && value !== null && text(value))
// The description is the source's own prose: only line endings and surrounding space are normalised, so Markdown structure survives.
const preserveDescription = (value) => text(value).replace(/\r\n?/g, '\n')
const comparableDescription = (value) => text(value).replace(/\s+/g, ' ')
// A format is recorded only when the source declares a known one; nothing is guessed from the text.
const declaredFormat = (value) => { const format = normaliseDescriptionFormat(value); return DESCRIPTION_FORMATS.includes(format) ? format : '' }
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}
const fingerprint = (value) => {
  let hash = 2166136261
  for (const character of stableStringify(value)) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

const sourceIdentity = (source = {}) => ({
  id: text(source.id || source.sourceId || source.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  name: text(source.name),
  format: text(source.format).toLowerCase(),
  generatedAt: text(source.generatedAt || source.sourceGeneratedAt),
  version: text(source.version),
  reference: text(source.reference),
})

export const normalizeCatalogSource = (source = {}) => {
  const normalized = sourceIdentity(source)
  const errors = []
  if (!normalized.id) errors.push('source.id or source.name is required')
  if (!normalized.name) errors.push('source.name is required')
  if (!normalized.format) errors.push('source.format is required')
  return { source: normalized, errors }
}

/** Map common JSON/CSV/API field aliases into an auditable, canonical row. */
export const mapCatalogSourceRow = (sourceRow = {}, { source = {}, rowNumber = 1 } = {}) => {
  const code = text(first(sourceRow, ['courseCode', 'course_code', 'code', 'catalogNumber']))
  const title = text(first(sourceRow, ['courseTitle', 'course_title', 'title', 'name']))
  const credits = Number(first(sourceRow, ['credits', 'creditHours', 'credit_hours']) ?? NaN)
  const subject = text(first(sourceRow, ['subject', 'subjectCode', 'subject_code']))
  const description = preserveDescription(first(sourceRow, ['description', 'notes', 'courseDescription', 'course_description']))
  const descriptionFormat = description ? declaredFormat(first(sourceRow, ['descriptionFormat', 'description_format'])) : ''
  const descriptionLanguage = description ? (normaliseSourceLanguage(first(sourceRow, ['descriptionLanguage', 'description_language'])) || '') : ''
  const sourceRecordId = text(first(sourceRow, ['sourceRecordId', 'source_record_id', 'id', 'courseId'])) || code
  const errors = []
  if (!code) errors.push('course code is required')
  if (!title) errors.push('course title is required')
  if (!Number.isFinite(credits) || credits < 0) errors.push('credits must be zero or greater')

  return {
    rowNumber,
    sourceRecordId,
    courseCode: code,
    courseTitle: title,
    credits,
    subject,
    description,
    descriptionFormat,
    descriptionLanguage,
    courseExtensions: {
      ...(sourceRow.acquisition ? { 'highered.acquisition': clone(sourceRow.acquisition) } : {}),
      'highered.source': {
        sourceId: source.id,
        sourceName: source.name,
        sourceFormat: source.format,
        sourceRecordId,
        sourceGeneratedAt: source.generatedAt || null,
        sourceVersion: source.version || null,
        sourceRow: rowNumber,
      },
      'highered.catalog': {
        subject: subject || null,
        description: description || null,
        descriptionFormat: descriptionFormat || null,
        descriptionLanguage: descriptionLanguage || null,
        academicPeriod: text(sourceRow.academicPeriod || sourceRow.termCode) || null,
        programEligibility: unique(sourceRow.programEligibility || sourceRow.programs),
        requiredFor: unique(sourceRow.requiredFor || sourceRow.required_for),
        tags: unique(sourceRow.tags),
      },
    },
    errors,
  }
}

const mergeIdenticalRows = (rows) => {
  const [firstRow] = rows
  const merged = clone(firstRow)
  const catalogExtension = merged.courseExtensions['highered.catalog']
  catalogExtension.programEligibility = unique(rows.flatMap((row) => row.courseExtensions['highered.catalog'].programEligibility))
  catalogExtension.requiredFor = unique(rows.flatMap((row) => row.courseExtensions['highered.catalog'].requiredFor))
  catalogExtension.tags = unique(rows.flatMap((row) => row.courseExtensions['highered.catalog'].tags))
  merged.courseExtensions['highered.source'].mergedSourceRows = rows.map((row) => row.sourceRecordId)
  const acquisitions = rows.map((row) => row.courseExtensions['highered.acquisition']).filter(Boolean)
  if (acquisitions.length) merged.courseExtensions['highered.acquisition'] = {
    ...clone(acquisitions[0]),
    categories: unique(acquisitions.flatMap((item) => item.categories || [])),
    observations: clone(acquisitions),
  }
  return merged
}

const coreIdentity = (row) => stableStringify({
  title: row.courseTitle.toLowerCase(),
  credits: row.credits,
  subject: row.subject.toLowerCase(),
  description: comparableDescription(row.description),
  descriptionFormat: row.descriptionFormat,
  descriptionLanguage: row.descriptionLanguage,
})

/**
 * Stage catalog data with exact duplicates safely merged and conflicting course
 * definitions held for human resolution. The output is accepted by
 * applyReviewedCatalogRows once the required approvals are supplied.
 */
export const stageCanonicalCatalogImport = ({ source, rows = [], stagedAt = new Date().toISOString() } = {}) => {
  const sourceResult = normalizeCatalogSource(source)
  const mapped = (Array.isArray(rows) ? rows : []).map((row, index) => mapCatalogSourceRow(row, { source: sourceResult.source, rowNumber: index + 1 }))
  const invalidRows = mapped.filter((row) => row.errors.length)
  const validRows = mapped.filter((row) => !row.errors.length)
  const byCode = new Map()
  for (const row of validRows) byCode.set(row.courseCode, [...(byCode.get(row.courseCode) || []), row])

  const acceptedRows = []
  const reviewRequired = []
  let deduplicatedRows = 0
  for (const [courseCode, candidates] of byCode) {
    const variants = new Map()
    for (const candidate of candidates) variants.set(coreIdentity(candidate), [...(variants.get(coreIdentity(candidate)) || []), candidate])
    if (variants.size > 1) {
      reviewRequired.push({
        type: 'conflicting_course_definition', courseCode,
        rowNumbers: candidates.map((row) => row.rowNumber),
        reason: 'Rows with the same course code disagree on title, credits, subject, or description.',
      })
      continue
    }
    acceptedRows.push(mergeIdenticalRows(candidates))
    deduplicatedRows += Math.max(0, candidates.length - 1)
  }

  const snapshot = {
    schemaVersion: CANONICAL_CATALOG_IMPORT_VERSION,
    source: sourceResult.source,
    stagedAt,
    suppliedRows: Array.isArray(rows) ? rows.length : 0,
    acceptedRows: acceptedRows.length,
    invalidRows: invalidRows.length,
    reviewRequired: reviewRequired.length,
    deduplicatedRows,
  }
  snapshot.fingerprint = fingerprint({ source: snapshot.source, rows: acceptedRows.map((row) => ({ code: row.courseCode, title: row.courseTitle, credits: row.credits, extensions: row.courseExtensions })) })
  return {
    snapshot,
    rows: acceptedRows,
    invalidRows: invalidRows.map(({ rowNumber, sourceRecordId, errors }) => ({ rowNumber, sourceRecordId, errors })),
    reviewRequired,
    errors: sourceResult.errors,
  }
}

/**
 * Adapter for Query's already-normalized course model. It is intentionally a
 * thin profile over canonical staging so provenance, validation, duplicate
 * handling, and approval requirements remain identical to every other source.
 */
export const stagePreprocessedCatalogModel = (model = {}, { reference = '', stagedAt = new Date().toISOString() } = {}) => {
  const metadata = model?.metadata || {}
  const rows = Array.isArray(model?.catalogCourses) ? model.catalogCourses : []
  return stageCanonicalCatalogImport({
    source: {
      id: `source-catalog-${text(metadata.sourceCatalogId || 'unknown')}`,
      name: text(metadata.sourceCatalogName || 'Pre-processed catalog model'),
      format: 'json',
      generatedAt: text(metadata.sourceGeneratedAt || metadata.generatedAt),
      version: text(rows[0]?.version || metadata.generatedAt),
      reference,
    },
    rows,
    stagedAt,
  })
}

/** Create an editable release whose provenance permanently identifies the staged source snapshot. */
export const createReleaseFromCanonicalImport = ({ stagedImport, id, title, termId, effectiveFrom, effectiveTo, actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString() } = {}) => {
  if (!stagedImport?.snapshot) return { release: null, errors: ['a staged canonical import is required'] }
  if (stagedImport.errors?.length || stagedImport.invalidRows?.length || stagedImport.reviewRequired?.length) {
    return { release: null, errors: ['the staged import has unresolved source, validation, or conflict findings'] }
  }
  return {
    release: createCatalogRelease({
      id, title, termId, effectiveFrom, effectiveTo, createdBy: actor, createdAt: at,
      extensions: { 'highered.import': { ...clone(stagedImport.snapshot), importedBy: actor } },
    }),
    errors: [],
  }
}

/** Apply only an explicitly approved staging result to its new draft release. */
export const applyCanonicalCatalogImport = (release, stagedImport, {
  review = {}, actor = CATALOG_ADMIN_ROLE, at = new Date().toISOString(),
} = {}) => {
  if (!stagedImport?.snapshot) return { release: null, errors: ['a staged canonical import is required'] }
  if (stagedImport.errors?.length || stagedImport.invalidRows?.length || stagedImport.reviewRequired?.length) {
    return { release: null, errors: ['the staged import has unresolved source, validation, or conflict findings'] }
  }
  if (!review.mappingApproved || !review.duplicateResolutionApproved || !review.catalogReleaseApproved) {
    return { release: null, errors: ['mapping, duplicate resolution, and catalog release review must be approved before rows are applied'] }
  }
  return applyReviewedCatalogRows(release, {
    rows: stagedImport.rows,
    review: { mappingApproved: true, catalogReleaseApproved: true },
    actor,
    at,
  })
}
