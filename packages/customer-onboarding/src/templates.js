import { CATALOG_IMPORT_FIELDS } from '../../setup-orchestrator/src/catalog-import.js'
import { normalizeHeader, resolveHeaders } from '../../file-ingestion-manager/src/header-mapping.js'

/**
 * What a new customer sends, and how it is converted. Each entity has a column
 * list (the template), a key, and a wave: a later wave refers to an earlier one
 * (a section needs its course and term), so waves load in order.
 *
 * Column names follow the aliases the ingestion manager already resolves
 * (student_id, term_code, program_code, status, amount), so a file from a
 * provider that says "Student ID" or "Term" still maps without a hand edit.
 */
// `oneOf` limits a column to a list of words (compared without regard to case, kept in lower case);
// `min` is the lowest number allowed.
const col = (id, type = 'string', required = false, limits = {}) => ({ id, type, required, ...limits })

export const CHARGE_KINDS = Object.freeze(['charge', 'payment', 'aid', 'credit'])

export const ENTITIES = Object.freeze({
  terms: { wave: 1, key: ['term_code'], via: 'csv', title: 'Academic terms', columns: [col('term_code', 'string', true), col('name', 'string', true), col('start_date', 'date', true), col('end_date', 'date', true)] },
  programs: { wave: 1, key: ['program_code'], via: 'csv', title: 'Programs', columns: [col('program_code', 'string', true), col('title', 'string', true), col('level'), col('department')] },
  courses: {
    wave: 1, key: ['course_code'], via: 'csv', title: 'Courses (catalog)',
    // The catalog fields are the setup orchestrator's own, so the two cannot drift apart.
    columns: CATALOG_IMPORT_FIELDS.filter((field) => ['course_code', 'title', 'credits', 'subject', 'description'].includes(field.id))
      .map((field) => col(field.id, field.id === 'credits' ? 'number' : 'string', field.required)),
  },
  sections: {
    wave: 2, key: ['term_code', 'course_code', 'section_code'], via: 'csv', title: 'Sections',
    columns: [col('term_code', 'string', true), col('course_code', 'string', true), col('section_code', 'string', true), col('delivery_mode'), col('capacity', 'number'), col('instructor_id'), col('meeting_days'), col('start_time'), col('end_time')],
  },
  staff: { wave: 2, key: ['staff_id'], via: 'csv', title: 'Staff and faculty', columns: [col('staff_id', 'string', true), col('name', 'string', true), col('email', 'email', true), col('role', 'string', true), col('department')] },
  students: {
    wave: 3, key: ['student_id'], via: 'csv', title: 'Students',
    columns: [col('student_id', 'string', true), col('first_name', 'string', true), col('last_name', 'string', true), col('email', 'email', true), col('program_code', 'string', true), col('term_code', 'string', true), col('status', 'string', true)],
  },
  enrollments: {
    wave: 4, key: ['student_id', 'term_code', 'course_code', 'section_code'], via: 'csv', title: 'Enrollments',
    columns: [col('student_id', 'string', true), col('term_code', 'string', true), col('course_code', 'string', true), col('section_code', 'string', true), col('status', 'string', true)],
  },
  aid_awards: {
    wave: 4, key: ['student_id', 'term_code', 'award_type'], via: 'csv', title: 'Financial aid awards',
    columns: [col('student_id', 'string', true), col('term_code', 'string', true), col('award_type', 'string', true), col('amount', 'number', true), col('status', 'string', true)],
  },
  grades: {
    wave: 4, key: ['student_id', 'term_code', 'course_code'], via: 'csv', title: 'Grades (academic history)',
    // `points` is the quality points for the grade; when a file leaves it blank the records module applies the
    // standard 4.0 letter scale, and a grade that scale does not cover is shown but not counted in the average.
    columns: [col('student_id', 'string', true), col('term_code', 'string', true), col('course_code', 'string', true), col('credits', 'number', true, { min: 0 }), col('grade', 'string', true), col('points', 'number', false, { min: 0 })],
  },
  charges: {
    wave: 4, key: ['ledger_id'], via: 'csv', title: 'Student account charges and payments',
    // `amount` is in currency units (dollars, cents allowed) and never negative: a charge adds to what is owed,
    // and a payment, aid or credit takes away from it, so the direction comes from `kind`.
    columns: [col('ledger_id', 'string', true), col('student_id', 'string', true), col('term_code', 'string', true), col('kind', 'string', true, { oneOf: CHARGE_KINDS }), col('category'), col('description'), col('amount', 'number', true, { min: 0 }), col('posted_date', 'date', true)],
  },
})

/** Feeds that arrive as API envelopes rather than files. Contract: src/contracts/dining-imports.js. */
export const API_FEEDS = Object.freeze({
  dining_locations: { title: 'Dining locations', stage: 'POST /v1/dining/imports/locations', publish: 'POST /v1/dining/imports/{import_id}/publish', note: 'Staged and validated first; a stale or malformed feed cannot publish; publishing needs step-up verification.' },
  sis_edfi: { title: 'Student information system (Ed-Fi ODS/API)', stage: 'Run the ingestion manager SIS sync (Ed-Fi ODS/API, Data Standard 4.x): terms, students, sections and enrollments are read, mapped to the entity templates and staged', publish: 'Review the mapping report and the rejected-row counts, then publish each entity in wave order', note: 'Read-only access with a key and secret kept as references; rejected rows are reported by number, column and code, never by content; a sync leaves an archive manifest, not the data.' },
  dining_menus: { title: 'Dining menus', stage: 'POST /v1/dining/imports/menus', publish: 'POST /v1/dining/imports/{import_id}/publish', note: 'No student identity, balances or health information in the feed.' },
})

/** What a column must point at, so a later wave never refers to something that is not there. */
const ref = (column, entity, targetColumn = column) => ({ column, entity, targetColumn })
export const REFERENCES = Object.freeze({
  sections: [ref('term_code', 'terms'), ref('course_code', 'courses')],
  students: [ref('program_code', 'programs'), ref('term_code', 'terms')],
  enrollments: [ref('student_id', 'students'), ref('term_code', 'terms'), ref('course_code', 'courses')],
  aid_awards: [ref('student_id', 'students'), ref('term_code', 'terms')],
  grades: [ref('student_id', 'students'), ref('term_code', 'terms'), ref('course_code', 'courses')],
  charges: [ref('student_id', 'students'), ref('term_code', 'terms')],
})

export const entityNames = () => Object.keys(ENTITIES)

/** A blank template: the header row, then one example row of the types expected. */
export const templateCsv = (entity) => {
  const definition = ENTITIES[entity]
  if (!definition) throw new RangeError(`Unknown entity: ${entity}`)
  const example = { string: 'text', date: '2026-08-24', number: '0', email: 'name@college.edu' }
  const quote = (value) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)
  return `${definition.columns.map((item) => item.id).join(',')}\n${definition.columns.map((item) => quote(example[item.type])).join(',')}\n`
}

const CHECKS = Object.freeze({
  date: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value),
  number: (value) => /^-?\d+(\.\d+)?$/.test(value),
  email: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  string: () => true,
})
const ERROR_FOR = Object.freeze({ date: 'bad_date', number: 'bad_number', email: 'bad_email' })
const outOfRange = (column, raw) => (column.min !== undefined && Number(raw) < column.min) || (column.oneOf && !column.oneOf.includes(raw.toLowerCase()))

/**
 * Convert source rows to the entity's shape. Headers resolve deterministically first (the ingestion
 * manager's resolver); `approvedMappings` ({ column: sourceHeader }) are mappings a person accepted,
 * for example AI proposals. A required column that cannot be found stops the conversion; a bad row
 * is rejected with the column and the kind of problem, never the value. `existingKeys` is a Set of
 * keys (see `recordKey`) already waiting in another file; a row with one of them is rejected as
 * `already_staged`, so two files cannot carry the same record.
 */
export const recordKey = (entity, record) => ENTITIES[entity].key.map((id) => record[id]).join('\u0000')

export const convertRows = ({ entity, rows = [], headers, approvedMappings = {}, existingKeys } = {}) => {
  const definition = ENTITIES[entity]
  if (!definition) return { ok: false, stoppedFor: [`unknown entity ${entity}`] }
  const present = headers || [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const expected = definition.columns.map((item) => item.id)
  const resolution = resolveHeaders(expected, present)
  const mapping = { ...resolution.resolved }
  const approved = []
  for (const [column, header] of Object.entries(approvedMappings)) {
    if (expected.includes(column) && present.includes(header) && !Object.values(mapping).includes(header)) {
      mapping[column] = header
      approved.push({ column, header })
    }
  }
  const missing = expected.filter((id) => !mapping[id])
  const requiredMissing = definition.columns.filter((item) => item.required && !mapping[item.id]).map((item) => item.id)
  const report = { entity, resolution: { exact: resolution.exact, normalized: resolution.normalized, aliased: resolution.aliased, approved, missing, unused: present.filter((header) => !Object.values(mapping).includes(header)) } }
  if (requiredMissing.length) return { ok: false, stoppedFor: requiredMissing.map((id) => `required column ${id} was not found`), ...report }

  const accepted = []
  const rejected = []
  const seen = new Set()
  const byError = {}
  rows.forEach((row, index) => {
    const record = {}
    const errors = []
    for (const column of definition.columns) {
      const raw = mapping[column.id] ? String(row[mapping[column.id]] ?? '').trim() : ''
      if (!raw) { if (column.required) errors.push({ column: column.id, code: 'required' }); continue }
      if (!CHECKS[column.type](raw)) { errors.push({ column: column.id, code: ERROR_FOR[column.type] }); continue }
      if (outOfRange(column, raw)) { errors.push({ column: column.id, code: column.oneOf ? 'bad_value' : 'out_of_range' }); continue }
      record[column.id] = column.type === 'number' ? Number(raw) : column.oneOf ? raw.toLowerCase() : raw
    }
    if (!errors.length) {
      const key = definition.key.map((id) => record[id]).join('\u0000')
      if (seen.has(key)) errors.push({ column: definition.key.join('+'), code: 'duplicate_key' })
      else if (existingKeys?.has(key)) errors.push({ column: definition.key.join('+'), code: 'already_staged' })
      else seen.add(key)
    }
    if (errors.length) {
      rejected.push({ row: index + 1, errors })
      for (const error of errors) byError[error.code] = (byError[error.code] || 0) + 1
    } else accepted.push(record)
  })
  return { ok: true, ...report, accepted, rejected, summary: { total: rows.length, accepted: accepted.length, rejected: rejected.length, byError } }
}

export { normalizeHeader }
