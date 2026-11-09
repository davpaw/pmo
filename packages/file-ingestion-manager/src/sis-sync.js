import { EdFiError } from './sis-edfi-client.js'
import { RESOURCES_FOR, mapEdFi } from './sis-edfi-mapping.js'
import { normaliseValue } from '../../../src/contracts/vocabularies.js'

/**
 * One SIS pull, from Ed-Fi to rows ready for the platform stores.
 *
 *   read (client) -> map (sis-edfi-mapping) -> stage (this file) -> archive entry
 *
 * Staging follows the ingestion manager's rules: a record needs its required columns, a record key may
 * be staged once per integration and process date, and a failed record is kept as a failure rather
 * than dropped. What this file adds is what a SIS feed needs: it never lets a rejected record's
 * contents out. Rejections are reported as a row number, a column and a code; staged failure records
 * carry `row-N` instead of the record's own key. The raw Ed-Fi payload is not kept after mapping.
 *
 * Column rules copy the onboarding templates in @highered/customer-onboarding (a package this one may
 * not import); a change there needs the same change here.
 */
export const EDFI_CONNECTOR_VERSION = '1.0.0'
/**
 * The version of the onboarding templates these column rules copy (customer-onboarding TEMPLATE_VERSION). A test in
 * customer-onboarding holds the two equal, since this package may not import that one.
 */
export const ONBOARDING_TEMPLATE_VERSION = '2026-11-08.templates.v2'
export const DEFAULT_ARCHIVE_RETENTION_DAYS = 365
export const ARCHIVE_LIMIT = 200

const date = { type: 'date', required: true }
const required = { type: 'string', required: true }
const coded = (vocabulary) => ({ type: 'string', required: true, vocabulary })
const ENTITY_RULES = Object.freeze({
  terms: { key: ['term_code'], columns: { term_code: required, name: required, start_date: date, end_date: date } },
  students: {
    key: ['student_id'],
    columns: { student_id: required, first_name: required, last_name: required, email: { type: 'email', required: true }, program_code: required, term_code: required, status: coded('student-status') },
  },
  sections: { key: ['term_code', 'course_code', 'section_code'], columns: { term_code: required, course_code: required, section_code: required } },
  enrollments: {
    key: ['student_id', 'term_code', 'course_code', 'section_code'],
    columns: { student_id: required, term_code: required, course_code: required, section_code: required, status: coded('enrollment-status') },
  },
})

/** Terms first: later entities refer to them. */
const WAVE_ORDER = Object.freeze(['terms', 'students', 'sections', 'enrollments'])
const DRIVING_RESOURCE = Object.freeze({ students: 'students', sections: 'sections', enrollments: 'studentSectionAssociations' })

const isDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value)
}
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const CHECKS = Object.freeze({ string: () => true, date: isDate, email: isEmail })
const BAD_CODE = Object.freeze({ date: 'bad_date', email: 'bad_email' })

/** The duplicate key the ingestion manager uses for a staged record. */
export const stagedKey = ({ integrationId, externalId, processDate }) => `${integrationId}|${externalId}|${processDate}`

/**
 * Validate and de-duplicate mapped rows.
 *
 * @param {{ entity: string, rows: Array<{ position: number, values: object, issues: object[] }>, processDate: string,
 *   startedAt: string, existingKeys?: Set<string>, errorMode?: 'continue' | 'abort', version?: string }} input
 */
export const stageEntity = ({ entity, rows, processDate, startedAt, existingKeys = new Set(), errorMode = 'continue', version = EDFI_CONNECTOR_VERSION }) => {
  const rules = ENTITY_RULES[entity]
  const integrationId = `sis-edfi-${entity}`
  const seen = new Set()
  const accepted = []
  const rejected = []
  const stagedRecords = []
  const byError = {}
  let duplicates = 0
  let aborted = false
  // Counts only, never values: how many coded values matched a vocabulary and how many it did not list.
  const vocabulary = { recognised: 0, quarantined: 0 }

  for (const row of rows) {
    const errors = []
    const values = { ...row.values }
    for (const [column, rule] of Object.entries(rules.columns)) {
      const value = values[column] ?? ''
      if (value === '') {
        if (rule.required) errors.push({ column, code: row.issues.find((issue) => issue.column === column)?.code ?? 'required' })
      } else if (!CHECKS[rule.type](value)) errors.push({ column, code: BAD_CODE[rule.type] })
      else if (row.issues.some((issue) => issue.column === column)) errors.push({ column, code: row.issues.find((issue) => issue.column === column).code })
      else if (rule.vocabulary) {
        // The mapping only writes ids the registry lists; a value it does not list is quarantined, never passed on.
        const result = normaliseValue(rule.vocabulary, value)
        if (result.ok) { vocabulary.recognised += 1; if (result.id !== null && result.id !== value) values[column] = result.id }
        else { vocabulary.quarantined += 1; errors.push({ column, code: 'bad_value' }) }
      }
    }
    const externalId = rules.key.map((column) => row.values[column]).join('/')
    const key = stagedKey({ integrationId, externalId, processDate })
    if (!errors.length) {
      if (seen.has(key)) { errors.push({ column: rules.key.join('+'), code: 'duplicate_key' }); duplicates += 1 }
      else if (existingKeys.has(key)) { errors.push({ column: rules.key.join('+'), code: 'already_staged' }); duplicates += 1 }
    }

    const base = { id: `${integrationId}-${processDate}-${row.position}`, integrationId, version, processDate, importedAt: startedAt }
    if (errors.length) {
      rejected.push({ row: row.position, errors })
      for (const { code } of errors) byError[code] = (byError[code] ?? 0) + 1
      stagedRecords.push({ ...base, externalId: `row-${row.position}`, processed: false, duplicate: errors.some(({ code }) => code === 'duplicate_key' || code === 'already_staged'), status: 'failed', message: errors.map(({ column, code }) => `${column}: ${code}`).join('; ') })
      if (errorMode === 'abort') { aborted = true; break }
    } else {
      seen.add(key)
      accepted.push(values)
      stagedRecords.push({ ...base, externalId, processed: true, duplicate: false, status: 'completed', message: 'Mapped and staged for downstream processing.' })
    }
  }

  return {
    accepted,
    rejected,
    stagedRecords,
    report: { entity, templateVersion: ONBOARDING_TEMPLATE_VERSION, total: rows.length, accepted: accepted.length, rejected: rejected.length, duplicates, byError, vocabulary, aborted },
  }
}

/* --------------------------------------------------------------- archive and retention */

export const clampRetentionDays = (value) => Math.min(3650, Math.max(1, Number.parseInt(value, 10) || DEFAULT_ARCHIVE_RETENTION_DAYS))

/** A sync leaves a manifest (what ran, when, how many), not the data. Same shape the console's archive uses. */
export const archiveEntry = ({ integrationId, version = EDFI_CONNECTOR_VERSION, startedAt, processDate, status, records, retentionDays }) => ({
  fileName: `${integrationId}_${processDate}_${startedAt.replace(/[:.]/g, '-').slice(0, 19)}.sync`,
  integrationId,
  version,
  archivedAt: startedAt,
  processDate,
  status,
  records,
  retainUntil: new Date(Date.parse(startedAt) + clampRetentionDays(retentionDays) * 86_400_000).toISOString(),
})

/** The console's purge rule: drop entries archived before the cutoff; an entry whose date cannot be read is kept. */
export const purgeArchive = (entries, { retentionDays = DEFAULT_ARCHIVE_RETENTION_DAYS, now = Date.now() } = {}) => {
  const cutoff = now - clampRetentionDays(retentionDays) * 86_400_000
  const kept = entries.filter((entry) => {
    const archivedAt = Date.parse(entry.archivedAt)
    return Number.isNaN(archivedAt) || archivedAt >= cutoff
  })
  return { kept, removed: entries.length - kept.length }
}

/* ------------------------------------------------------------------------------- sync */

/**
 * @param {{
 *   client: ReturnType<typeof import('./sis-edfi-client.js').createEdFiClient>,
 *   asOf: string, entities?: string[], processDate?: string, startedAt?: string,
 *   since?: number, existingKeys?: Set<string>, archive?: object[], retentionDays?: number,
 *   errorMode?: 'continue' | 'abort',
 * }} options
 *
 * `since` is a change version (the previous run's `cursor.next`): only changed students, sections and
 * enrollments are read. Lookups (emails, programs, sessions) are always read in full, so a change that
 * only touches a lookup is picked up by the next full sync. Deletes are counted, never applied.
 */
export const syncEdFi = async ({
  client, asOf, entities = [...WAVE_ORDER], processDate = asOf, startedAt = new Date().toISOString(),
  since, existingKeys = new Set(), archive = [], retentionDays = DEFAULT_ARCHIVE_RETENTION_DAYS, errorMode = 'continue',
}) => {
  const wanted = WAVE_ORDER.filter((entity) => entities.includes(entity))
  const unknown = entities.filter((entity) => !WAVE_ORDER.includes(entity))
  if (unknown.length || !wanted.length) throw new RangeError(`Entities must be among ${WAVE_ORDER.join(', ')}`)
  const incremental = since !== undefined && since !== null

  const versions = await client.availableChangeVersions()
  if (incremental && !versions) throw new EdFiError('change_queries_unavailable', 'This Ed-Fi server has change queries switched off; run a full sync')
  if (incremental && since < versions.oldestChangeVersion) throw new EdFiError('change_window_expired', 'The saved change version is older than the server keeps; run a full sync')
  const maxChangeVersion = versions?.newestChangeVersion

  const driving = new Set(wanted.map((entity) => DRIVING_RESOURCE[entity]).filter(Boolean))
  const resources = {}
  for (const resource of new Set(wanted.flatMap((entity) => RESOURCES_FOR[entity]))) {
    resources[resource] = await client.list(resource, {
      minChangeVersion: incremental && driving.has(resource) ? since : undefined,
      maxChangeVersion,
    })
  }
  const knownStudents = !incremental && wanted.includes('students') ? new Set(resources.students.map((student) => String(student.studentUniqueId ?? '').trim())) : undefined
  const mapped = mapEdFi(resources, { entities: wanted, asOf, knownStudents })

  const deletes = {}
  if (incremental) {
    for (const entity of wanted.filter((name) => DRIVING_RESOURCE[name])) {
      deletes[entity] = (await client.deletedIds(DRIVING_RESOURCE[entity], { minChangeVersion: since, maxChangeVersion })).length
    }
  }

  const result = { entities: {}, stagedRecords: [] }
  let aborted = false
  for (const entity of wanted) {
    if (aborted) { result.entities[entity] = { skipped: true, mapping: mapped[entity].report }; continue }
    const staged = stageEntity({ entity, rows: mapped[entity].rows, processDate, startedAt, existingKeys, errorMode })
    aborted = staged.report.aborted
    result.entities[entity] = { accepted: staged.accepted, rejected: staged.rejected, report: staged.report, mapping: mapped[entity].report }
    result.stagedRecords.push(...staged.stagedRecords)
  }

  const rejectedTotal = Object.values(result.entities).reduce((sum, item) => sum + (item.report?.rejected ?? 0), 0)
  const status = aborted ? 'aborted' : rejectedTotal ? 'completed_with_errors' : 'completed'
  const entries = wanted.filter((entity) => !result.entities[entity].skipped).map((entity) => archiveEntry({
    integrationId: `sis-edfi-${entity}`, startedAt, processDate, status, records: result.entities[entity].report.total, retentionDays,
  }))
  const purged = purgeArchive([...entries, ...archive], { retentionDays, now: Date.parse(startedAt) })

  return {
    ...result,
    status,
    templateVersion: ONBOARDING_TEMPLATE_VERSION,
    asOf,
    processDate,
    startedAt,
    mode: incremental ? 'incremental' : 'full',
    cursor: { next: versions ? versions.newestChangeVersion + 1 : null },
    deletes,
    archive: { entries: purged.kept.slice(0, ARCHIVE_LIMIT), purged: purged.removed },
    summary: { entities: wanted.length, accepted: Object.values(result.entities).reduce((sum, item) => sum + (item.report?.accepted ?? 0), 0), rejected: rejectedTotal },
  }
}
