import { CATALOG_IMPORT_FIELDS } from '../../setup-orchestrator/src/catalog-import.js'
import { normalizeHeader, resolveHeaders } from '../../file-ingestion-manager/src/header-mapping.js'
import { COLUMN_VOCABULARIES, DEFAULT_CURRENCY, VOCABULARY_REGISTRY_VERSION, normaliseValue, parseMoney, resolveVocabulary, summariseNormalisation } from '../../../src/contracts/vocabularies.js'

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
export const ROLE_STATUSES = Object.freeze(['active', 'pending-approval', 'expired', 'revoked'])
export const HOLD_STATUSES = Object.freeze(['active', 'released'])
const YES_NO = Object.freeze(['yes', 'no', 'true', 'false'])

export const ENTITIES = Object.freeze({
  terms: { wave: 1, key: ['term_code'], via: 'csv', title: 'Academic terms', columns: [col('term_code', 'string', true), col('name', 'string', true), col('start_date', 'date', true), col('end_date', 'date', true)] },
  programs: { wave: 1, key: ['program_code'], via: 'csv', title: 'Programs', columns: [col('program_code', 'string', true), col('title', 'string', true), col('level'), col('department')] },
  courses: {
    wave: 1, key: ['course_code'], via: 'csv', title: 'Courses (catalog)',
    // The catalog fields are the setup orchestrator's own, so the two cannot drift apart.
    columns: CATALOG_IMPORT_FIELDS.filter((field) => ['course_code', 'title', 'credits', 'subject', 'description', 'description_format', 'description_language'].includes(field.id))
      .map((field) => col(field.id, field.id === 'credits' ? 'number' : 'string', field.required)),
  },
  sections: {
    wave: 2, key: ['term_code', 'course_code', 'section_code'], via: 'csv', title: 'Sections',
    columns: [col('term_code', 'string', true), col('course_code', 'string', true), col('section_code', 'string', true), col('delivery_mode'), col('capacity', 'number'), col('instructor_id'), col('meeting_days'), col('start_time'), col('end_time'), col('instructor_name'), col('room_building'), col('room_number'), col('final_date'), col('final_start_time'), col('final_end_time'), col('status', 'string', false, { oneOf: ['active', 'cancelled'] })],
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
  // Step 8.81.10: grades and assignments a college keeps in its learning management system (Blackboard first). They are
  // supplied by a file the college uploads (these templates) or by the LMS REST connection set up in setup; either way the
  // instructor reviews every row and confirms it before it becomes a record with the source "lms". `class_code` is the code the
  // Educator shows for the class; `grade` is a letter the college's scale uses (A to F, P, NP or I).
  class_assignments: {
    wave: 4, key: ['class_code', 'assignment_code'], via: 'csv', title: 'Class assignments (from the learning management system)',
    columns: [col('class_code', 'string', true), col('assignment_code', 'string', true), col('title', 'string', true), col('points', 'number', false, { min: 0 })],
  },
  class_grades: {
    wave: 4, key: ['class_code', 'student_id', 'assignment_code'], via: 'csv', title: 'Class grades (from the learning management system)',
    columns: [col('class_code', 'string', true), col('student_id', 'string', true), col('assignment_code', 'string', true), col('grade', 'string', true)],
  },
  charges: {
    wave: 4, key: ['ledger_id'], via: 'csv', title: 'Student account charges and payments',
    // `amount` is in currency units (dollars, cents allowed) and never negative: a charge adds to what is owed,
    // and a payment, aid or credit takes away from it, so the direction comes from `kind`.
    columns: [col('ledger_id', 'string', true), col('student_id', 'string', true), col('term_code', 'string', true), col('kind', 'string', true, { oneOf: CHARGE_KINDS }), col('category'), col('description'), col('amount', 'number', true, { min: 0 }), col('posted_date', 'date', true)],
  },
  // ---- the entities the beta adds (step 7.2.1 decided them, 7.2.2 loads them) ----
  // Deliberately without account or routing numbers, tax identifiers, dates of birth or free text about a person.
  role_assignments: {
    wave: 3, key: ['staff_id', 'role', 'scope'], via: 'csv', title: 'Role assignments',
    columns: [col('staff_id', 'string', true), col('role', 'string', true), col('scope', 'string', true), col('granted_date', 'date'), col('expires_date', 'date'), col('status', 'string', true, { oneOf: ROLE_STATUSES })],
  },
  compliance_obligations: {
    wave: 3, key: ['obligation_id'], via: 'csv', title: 'Compliance obligations',
    columns: [col('obligation_id', 'string', true), col('name', 'string', true), col('regulation'), col('cadence'), col('owner_id'), col('due_date', 'date', true), col('status', 'string', true)],
  },
  holds: {
    wave: 4, key: ['student_id', 'hold_code'], via: 'csv', title: 'Holds',
    // A hold is released when it has a release date or the status says so; a released hold never blocks registration.
    columns: [col('student_id', 'string', true), col('hold_code', 'string', true), col('hold_type', 'string', true), col('label'), col('owner'), col('placed_date', 'date'), col('released_date', 'date'), col('blocks_registration', 'string', false, { oneOf: YES_NO }), col('status', 'string', true, { oneOf: HOLD_STATUSES })],
  },
  advising_relationships: {
    wave: 4, key: ['student_id', 'advisor_id'], via: 'csv', title: 'Advising relationships',
    columns: [col('student_id', 'string', true), col('advisor_id', 'string', true), col('kind', 'string', false, { oneOf: ['primary', 'interim'] }), col('start_date', 'date'), col('end_date', 'date'), col('status', 'string', true, { oneOf: ['active', 'ended'] })],
  },
  transcript_requests: {
    wave: 4, key: ['request_id'], via: 'csv', title: 'Transcript requests',
    columns: [col('request_id', 'string', true), col('student_id', 'string', true), col('recipient', 'string', true), col('purpose'), col('status', 'string', true), col('requested_date', 'date', true)],
  },
  release_consents: {
    wave: 4, key: ['consent_id'], via: 'csv', title: 'Record release consents',
    columns: [col('consent_id', 'string', true), col('student_id', 'string', true), col('recipient', 'string', true), col('scope', 'string', true), col('granted_date', 'date'), col('expires_date', 'date', true)],
  },
  id_credentials: {
    wave: 4, key: ['student_id'], via: 'csv', title: 'Student ID credentials',
    // No card number: the status of the card is what the platform answers with.
    columns: [col('student_id', 'string', true), col('card_status', 'string', true), col('photo_status'), col('issued_date', 'date'), col('last_sync_date', 'date')],
  },
  payment_plans: {
    wave: 4, key: ['student_id', 'term_code'], via: 'csv', title: 'Payment plans',
    // `installment_amount` is in currency units (cents allowed), like charges.
    columns: [col('student_id', 'string', true), col('term_code', 'string', true), col('installments', 'number', false, { min: 1 }), col('paid_installments', 'number', false, { min: 0 }), col('installment_amount', 'number', false, { min: 0 }), col('next_due_date', 'date'), col('status', 'string', true)],
  },
  refunds: {
    wave: 4, key: ['refund_id'], via: 'csv', title: 'Refunds',
    // How the refund is sent is a label (original payment, bank transfer, check); never the account it goes to.
    columns: [col('refund_id', 'string', true), col('student_id', 'string', true), col('term_code'), col('amount', 'number', true, { min: 0 }), col('status', 'string', true, { oneOf: ['requested', 'approved', 'sent'] }), col('method', 'string', false, { oneOf: ['original-payment', 'bank-transfer', 'check'] }), col('requested_date', 'date', true), col('expected_date', 'date'), col('sent_date', 'date')],
  },
  aid_verifications: {
    wave: 4, key: ['student_id', 'aid_year'], via: 'csv', title: 'Aid verifications',
    // `documents` is a semicolon-separated list of the documents asked for, by name.
    columns: [col('student_id', 'string', true), col('aid_year', 'string', true), col('status', 'string', true), col('requested_date', 'date'), col('documents')],
  },
  sap_reviews: {
    wave: 4, key: ['student_id', 'term_code'], via: 'csv', title: 'Satisfactory academic progress reviews',
    columns: [col('student_id', 'string', true), col('term_code', 'string', true), col('status', 'string', true), col('gpa', 'number', false, { min: 0 }), col('pace', 'number', false, { min: 0 })],
  },
  program_requirements: {
    wave: 4, key: ['program_code', 'requirement_code'], via: 'csv', title: 'Program requirements',
    // What a program asks of its students. A requirement is met by credits, by courses, or by both.
    columns: [col('program_code', 'string', true), col('requirement_code', 'string', true), col('kind', 'string', true, { oneOf: ['core', 'major', 'general', 'elective'] }), col('credits_needed', 'number', false, { min: 0 }), col('courses_needed', 'number', false, { min: 0 })],
  },
  transfer_credits: {
    wave: 4, key: ['student_id', 'transfer_id'], via: 'csv', title: 'Transfer credits',
    // Credits a student brings from another institution. `awaiting` means the transcript arrived and the credits are not evaluated yet.
    columns: [col('student_id', 'string', true), col('transfer_id', 'string', true), col('institution'), col('credits', 'number', false, { min: 0 }), col('status', 'string', true, { oneOf: ['awaiting', 'evaluated', 'declined'] }), col('received_date', 'date')],
  },
  compliance_attestations: {
    wave: 4, key: ['obligation_id', 'staff_id'], via: 'csv', title: 'Compliance attestations',
    columns: [col('obligation_id', 'string', true), col('staff_id', 'string', true), col('status', 'string', true), col('completed_date', 'date')],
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
  class_grades: [ref('student_id', 'students')],
  charges: [ref('student_id', 'students'), ref('term_code', 'terms')],
  role_assignments: [ref('staff_id', 'staff')],
  compliance_obligations: [ref('owner_id', 'staff', 'staff_id')],
  holds: [ref('student_id', 'students')],
  advising_relationships: [ref('student_id', 'students'), ref('advisor_id', 'staff', 'staff_id')],
  transcript_requests: [ref('student_id', 'students')],
  release_consents: [ref('student_id', 'students')],
  transfer_credits: [ref('student_id', 'students')],
  program_requirements: [ref('program_code', 'programs')],
  id_credentials: [ref('student_id', 'students')],
  payment_plans: [ref('student_id', 'students'), ref('term_code', 'terms')],
  refunds: [ref('student_id', 'students'), ref('term_code', 'terms')],
  aid_verifications: [ref('student_id', 'students')],
  sap_reviews: [ref('student_id', 'students'), ref('term_code', 'terms')],
  compliance_attestations: [ref('obligation_id', 'compliance_obligations'), ref('staff_id', 'staff')],
})

export const entityNames = () => Object.keys(ENTITIES)

/**
 * The version of the templates: their columns, the vocabularies they use, the money and date rules and the effective-date
 * columns (entity-descriptors.js). Every load report names it, so a load can be read against the templates it used.
 */
export const TEMPLATE_VERSION = '2026-11-08.templates.v2'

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
 * Columns that took any text before they had a vocabulary and whose vocabulary is closed. Until a college's own values are
 * reviewed against the registry they run in transition: a recognised spelling still becomes its canonical id, and a value the
 * vocabulary does not list still loads as written, counted and flagged in the load report so it can be reviewed. Columns that
 * already had a list of allowed words (`oneOf`) stay enforced. `convertRows({ vocabularyMode: 'enforce' })` rejects the
 * unlisted value as `bad_value` for these columns too; moving the default to enforce is a separate decision (step 3.9.3 notes).
 */
export const VOCABULARY_TRANSITION_COLUMNS = Object.freeze(Object.entries(COLUMN_VOCABULARIES)
  .filter(([key, id]) => {
    const [entity, column] = key.split('.')
    const definition = ENTITIES[entity]?.columns.find((item) => item.id === column)
    return definition && !definition.oneOf && resolveVocabulary(id)?.mode === 'closed'
  })
  .map(([key]) => key))

/** A money column is a number called `amount` or ending `_amount`. It loads as dollars (as before) and as integer minor units. */
const MONEY_COLUMN = /(^|_)amount$/
const isMoney = (column) => column.type === 'number' && MONEY_COLUMN.test(column.id)
const MONEY_ERROR = Object.freeze({ too_many_decimals: 'too_many_decimals', too_large: 'out_of_range', negative_not_allowed: 'out_of_range' })

/**
 * Convert source rows to the entity's shape. Headers resolve deterministically first (the ingestion
 * manager's resolver); `approvedMappings` ({ column: sourceHeader }) are mappings a person accepted,
 * for example AI proposals. A required column that cannot be found stops the conversion; a bad row
 * is rejected with the column and the kind of problem, never the value. `existingKeys` is a Set of
 * keys (see `recordKey`) already waiting in another file; a row with one of them is rejected as
 * `already_staged`, so two files cannot carry the same record.
 */
const MAX_DUPLICATE_KEYS = 50
/** A record's key as a person reads it: the key columns' values, in order. */
export const displayKey = (definition, record) => definition.key.map((id) => record[id]).join(' / ')

export const recordKey = (entity, record) => ENTITIES[entity].key.map((id) => record[id]).join('\u0000')

export const convertRows = ({ entity, rows = [], headers, approvedMappings = {}, existingKeys, vocabularyMode = 'transition' } = {}) => {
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
  if (requiredMissing.length) return { ok: false, stoppedFor: requiredMissing.map((id) => `required column ${id} was not found`), templateVersion: TEMPLATE_VERSION, ...report }

  const accepted = []
  const rejected = []
  const seen = new Set()
  const byError = {}
  const duplicateKeys = []
  // A load report counts what the vocabularies and the money rules did, never the values: a rejected value is named by
  // its column and the kind of problem only, so a mapping mistake cannot put a person's data into a report.
  const vocabularyResults = []
  const respelled = { id: 0, label: 0, legacy: 0 }
  let loadedUnrecognised = 0
  const money = { currency: DEFAULT_CURRENCY, columns: definition.columns.filter(isMoney).map((item) => item.id), converted: 0, rejected: 0 }
  rows.forEach((row, index) => {
    const record = {}
    const errors = []
    for (const column of definition.columns) {
      const raw = mapping[column.id] ? String(row[mapping[column.id]] ?? '').trim() : ''
      if (!raw) { if (column.required) errors.push({ column: column.id, code: 'required' }); continue }
      if (!CHECKS[column.type](raw)) { errors.push({ column: column.id, code: ERROR_FOR[column.type] }); continue }
      const vocabulary = Object.hasOwn(COLUMN_VOCABULARIES, `${entity}.${column.id}`) ? COLUMN_VOCABULARIES[`${entity}.${column.id}`] : null
      if (vocabulary) {
        // A recognised spelling (any case, a label, a legacy spelling) loads as its canonical id; a value a closed code set does not
        // list is quarantined and the row is rejected as `bad_value`; an open code set keeps a value it does not list as written.
        const result = normaliseValue(vocabulary, raw)
        vocabularyResults.push({ vocabulary, result })
        if (!result.ok) {
          if (vocabularyMode === 'enforce' || !VOCABULARY_TRANSITION_COLUMNS.includes(`${entity}.${column.id}`)) { errors.push({ column: column.id, code: 'bad_value' }); continue }
          loadedUnrecognised += 1
          record[column.id] = raw
          continue
        }
        if (result.id !== null && result.id !== raw) respelled[result.matchedBy] += 1
        record[column.id] = result.id ?? raw
        continue
      }
      if (outOfRange(column, raw)) { errors.push({ column: column.id, code: column.oneOf ? 'bad_value' : 'out_of_range' }); continue }
      if (isMoney(column)) {
        // Exact decimal to integer minor units: no floating point, and a value with more decimals than the currency has is rejected.
        const parsed = parseMoney(raw, { currency: DEFAULT_CURRENCY, allowNegative: column.min !== 0 })
        if (!parsed.ok) { money.rejected += 1; errors.push({ column: column.id, code: MONEY_ERROR[parsed.reason] || 'bad_number' }); continue }
        money.converted += 1
        record[column.id] = Number(raw)
        record[`${column.id}_minor`] = parsed.minor
        record.currency = parsed.currency
        continue
      }
      record[column.id] = column.type === 'number' ? Number(raw) : column.oneOf ? raw.toLowerCase() : raw
    }
    if (!errors.length) {
      const key = definition.key.map((id) => record[id]).join('\u0000')
      const repeated = seen.has(key) ? 'duplicate_key' : existingKeys?.has(key) ? 'already_staged' : null
      if (repeated) {
        errors.push({ column: definition.key.join('+'), code: repeated })
        // The key is the record's identifier, never its content; it lets a steward find the repeated record.
        if (duplicateKeys.length < MAX_DUPLICATE_KEYS && !duplicateKeys.includes(displayKey(definition, record))) duplicateKeys.push(displayKey(definition, record))
      } else seen.add(key)
    }
    if (errors.length) {
      rejected.push({ row: index + 1, errors })
      for (const error of errors) byError[error.code] = (byError[error.code] || 0) + 1
    } else accepted.push(record)
  })
  const normalised = summariseNormalisation(vocabularyResults)
  for (const bucket of Object.values(normalised.byVocabulary)) delete bucket.samples
  const vocabulary = { version: VOCABULARY_REGISTRY_VERSION, mode: vocabularyMode, ...normalised, respelled: { ...respelled, total: respelled.id + respelled.label + respelled.legacy }, loadedUnrecognised }
  return { ok: true, ...report, templateVersion: TEMPLATE_VERSION, accepted, rejected, duplicateKeys, vocabulary, money, summary: { total: rows.length, accepted: accepted.length, rejected: rejected.length, byError } }
}

export { normalizeHeader }
