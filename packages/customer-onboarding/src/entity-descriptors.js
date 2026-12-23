import { ENTITIES, TEMPLATE_VERSION } from './templates.js'
import { ENTITY_SUPPLY } from './beta-entities.js'
import { COLUMN_VOCABULARIES, DEFAULT_CURRENCY } from '../../../src/contracts/vocabularies.js'
import { RECORD_ENVELOPE } from '../../../src/contracts/entity-design.js'

/**
 * How each onboarding entity is designed (step 3.9.3): what its owner declares, what every column means, how it is
 * classified, who may change it and how long it is kept. templates.js stays the plain, parseable list of columns the
 * public entity metadata reads; this file adds the design metadata the standard (src/contracts/entity-design.js)
 * requires, and `describeEntity` joins the two into the descriptor the standard checks.
 *
 * Descriptions are public: the entity browser can show them through reviewed declarations, so they say what a column
 * means and never carry a value. They avoid the words a public declaration refuses (see publicDescription).
 *
 * The record envelope (internal id, version, source, load, effective dates, lifecycle, supersession) is not a column:
 * the platform adds it when it stores a record (record-envelope-store.js, step 3.9.4). An entity declares which items it
 * is given, so the claim can be checked.
 */
export { TEMPLATE_VERSION }

/** The envelope items the records store gives a stored import (step 3.9.4). Every item is carried for every imported entity. */
export const STORE_ENVELOPE = Object.freeze(Object.keys(RECORD_ENVELOPE))

const CLASSES = Object.freeze({
  catalog: { note: 'reference data', retention: 'Kept while the college uses it. A change adds a version and earlier versions stay for history, for the period the college retention policy sets.' },
  education: { note: 'education data', retention: 'Kept for the period the college retention policy sets for education data. The platform retention job applies it to the current version and to earlier versions.' },
  financial: { note: 'financial data', retention: 'Kept for the period the college retention policy sets for financial data. The platform retention job applies it to the current version and to earlier versions.' },
  workforce: { note: 'employment and access data', retention: 'Kept for the period the college retention policy sets for employment and access data. The platform retention job applies it to the current version and to earlier versions.' },
  compliance: { note: 'compliance data', retention: 'Kept for the period the college retention policy sets for compliance data. The platform retention job applies it to the current version and to earlier versions.' },
})

const ACTIVE_ENDED = ['active', 'superseded', 'ended', 'voided']
const ACTIVE_ONLY = ['active', 'superseded', 'voided']

/**
 * What the owner declares for each entity: whether it holds a person's data, whether its values change over time, the
 * lifecycle states it uses, its retention class, and which existing columns carry its effective dates (`effective`).
 * An entity with no effective column takes the day it was loaded as its effective-from date.
 */
export const ENTITY_TRAITS = Object.freeze({
  terms: { personal: false, changes: false, lifecycle: ACTIVE_ONLY, class: 'catalog', effective: {} },
  programs: { personal: false, changes: false, lifecycle: ACTIVE_ONLY, class: 'catalog', effective: {} },
  courses: { personal: false, changes: false, lifecycle: ACTIVE_ONLY, class: 'catalog', effective: {} },
  sections: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'catalog', effective: {} },
  staff: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'workforce', effective: {} },
  students: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'education', effective: {} },
  enrollments: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'education', effective: {} },
  aid_awards: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'financial', effective: {} },
  grades: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'education', effective: {} },
  class_assignments: { personal: false, changes: true, lifecycle: ACTIVE_ONLY, class: 'education', effective: {} },
  class_grades: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'education', effective: {} },
  charges: { personal: true, changes: false, lifecycle: ACTIVE_ONLY, class: 'financial', effective: { from: 'posted_date' } },
  role_assignments: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'workforce', effective: { from: 'granted_date', to: 'expires_date' } },
  compliance_obligations: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'compliance', effective: {} },
  holds: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'education', effective: { from: 'placed_date', to: 'released_date' } },
  advising_relationships: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'education', effective: { from: 'start_date', to: 'end_date' } },
  transcript_requests: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'education', effective: { from: 'requested_date' } },
  program_requirements: { personal: false, changes: true, lifecycle: ACTIVE_ONLY, class: 'catalog', effective: {} },
  transfer_credits: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'education', effective: { from: 'received_date' } },
  release_consents: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'education', effective: { from: 'granted_date', to: 'expires_date' } },
  id_credentials: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'education', effective: { from: 'issued_date' } },
  payment_plans: { personal: true, changes: true, lifecycle: ACTIVE_ENDED, class: 'financial', effective: {} },
  refunds: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'financial', effective: { from: 'requested_date' } },
  aid_verifications: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'financial', effective: { from: 'requested_date' } },
  sap_reviews: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'financial', effective: {} },
  compliance_attestations: { personal: true, changes: true, lifecycle: ACTIVE_ONLY, class: 'compliance', effective: { from: 'completed_date' } },
})

/** What each entity is, in a sentence that may be shown publicly. It is the entity's description in the entity browser. */
export const ENTITY_SUMMARY = Object.freeze({
  terms: 'The academic terms the college runs, with their first and last days.',
  programs: 'The programs of study the college offers, with their level and department.',
  courses: 'The courses in the catalog, with their credits and subject.',
  sections: 'The sections offered in each term, with their delivery mode, capacity, instructor and meeting pattern.',
  staff: 'The staff and faculty members who work for the college, with their department and job role.',
  students: 'The students of the college, with the program and term they belong to and where they stand.',
  enrollments: 'Which sections each student is enrolled in, and where each enrollment stands.',
  aid_awards: 'The financial aid awarded to students each term, with its type, amount and status.',
  grades: 'The grades students earned in courses each term.',
  class_assignments: 'The assignments an instructor grades in a class, as the learning management system lists them.',
  class_grades: 'The grades students earned on each assignment of a class, supplied by the learning management system and confirmed by the instructor.',
  charges: 'The entries on student accounts: charges, payments, aid and credits.',
  role_assignments: 'The platform roles staff hold, the part of the college each covers, and when it applies.',
  compliance_obligations: 'The compliance obligations the college must meet, with their regulation, cadence, owner and due date.',
  holds: 'The holds placed on students, who placed them and whether they stop registration.',
  advising_relationships: 'Which advisor works with which student, and for how long.',
  transcript_requests: 'The transcripts students asked the college to send, and where each request stands.',
  program_requirements: 'What each program asks of its students: the requirements, their kind and the credits or courses needed.',
  transfer_credits: 'The credits a student brings from another institution, and whether the college has evaluated them.',
  release_consents: 'What students agreed the college may release, to whom and until when.',
  id_credentials: 'The status of each student ID card and its photo, never the card number.',
  payment_plans: 'The payment plans students use to pay a term, with the installments and their status.',
  refunds: 'The refunds owed to students, how they are sent and where each stands.',
  aid_verifications: 'The aid verifications students must complete, with the documents asked for and their status.',
  sap_reviews: 'The satisfactory academic progress reviews that decide aid eligibility, with their outcome.',
  compliance_attestations: 'Which staff members attested to which compliance obligation, and when.',
})

/** [description, classification, personalData, extra]. A column with no entry here is a gap, and a test fails for it. */
const D = (description, classification, personalData, extra = {}) => ({ description, classification, personalData, ...extra })
const PUB = (description, extra) => D(description, 'public', false, extra)
const ID = (description, extra) => D(description, 'identity', true, extra)
const RES = (description, extra) => D(description, 'restricted', true, extra)

const STUDENT_ID = ID('The identifier the student information system gives the student.')
const TERM = (what) => PUB(`The code of the academic term ${what}.`)
const COURSE = (what) => PUB(`The code of the course ${what}.`)

const DATE = { format: 'ISO 8601 date (YYYY-MM-DD)' }
const CREDITS = { unit: 'credits' }

/** The meaning, classification and extras of every column, by `entity.column`. */
export const COLUMN_METADATA = Object.freeze({
  'terms.term_code': PUB('The code that names an academic term, such as a year and season.'),
  'terms.name': PUB('The name of the term as people read it.'),
  'terms.start_date': PUB('The first day of the term.', DATE),
  'terms.end_date': PUB('The last day of the term.', DATE),

  'programs.program_code': PUB('The code that names a program of study.'),
  'programs.title': PUB('The title of the program.'),
  'programs.level': PUB('The level of award the program leads to.'),
  'programs.department': PUB('The department that owns the program.'),

  'courses.course_code': PUB('The code that names a course in the catalog.'),
  'courses.title': PUB('The title of the course.'),
  'courses.credits': PUB('The credits the course carries.', CREDITS),
  'courses.subject': PUB('The subject area the course belongs to.'),
  'courses.description': PUB('The catalog description of the course, kept as the source wrote it.'),
  'courses.description_format': PUB('How the description is written: plain_text or markdown. Left empty unless the source says so.'),
  'courses.description_language': PUB('The language of the description as the source states it, such as en-US. Left empty unless the source says so.'),

  'sections.term_code': TERM('the section runs in'),
  'sections.course_code': COURSE('the section teaches'),
  'sections.section_code': PUB('The code that names the section within its course and term.'),
  'sections.delivery_mode': PUB('How the section is delivered: in person, online, hybrid or off site.'),
  'sections.capacity': PUB('The number of seats the section offers.', { unit: 'seats' }),
  'sections.instructor_id': ID('The staff identifier of the instructor who teaches the section.'),
  'sections.meeting_days': PUB('The days of the week the section meets.'),
  'sections.start_time': PUB('The local time a meeting starts, as the college sends it.', { format: 'Local clock time, 24 hour (HH:MM)' }),
  'sections.end_time': PUB('The local time a meeting ends, as the college sends it.', { format: 'Local clock time, 24 hour (HH:MM)' }),
  'sections.instructor_name': PUB('The instructor name exactly as the college publishes it in the class schedule. Leave it empty when the college does not publish one.'),
  'sections.room_building': PUB('The building the section meets in, as the college publishes it. Leave it empty when none is published.'),
  'sections.room_number': PUB('The room the section meets in, as the college publishes it. Leave it empty when none is published.'),
  'sections.final_date': PUB('The date of the section\'s final exam, as the college publishes it.', { format: 'Date (YYYY-MM-DD)' }),
  'sections.final_start_time': PUB('The campus local time the final exam starts, as the college sends it.', { format: 'Local clock time, 24 hour (HH:MM)' }),
  'sections.status': PUB('Whether the section is running: active, or cancelled by the department. Leave it empty for an active section; an empty value is read as active.'),
  'sections.final_end_time': PUB('The campus local time the final exam ends, as the college sends it.', { format: 'Local clock time, 24 hour (HH:MM)' }),

  'staff.staff_id': ID('The identifier the HR system gives the staff or faculty member.'),
  'staff.name': ID('The full name of the staff or faculty member.'),
  'staff.email': ID('The college email address of the staff or faculty member.'),
  'staff.role': ID('The job role of the staff or faculty member.'),
  'staff.department': ID('The department the staff or faculty member works in.'),

  'students.student_id': STUDENT_ID,
  'students.first_name': ID('The first name of the student as the student information system holds it.'),
  'students.last_name': ID('The last name of the student as the student information system holds it.'),
  'students.email': ID('The college email address of the student.'),
  'students.program_code': RES('The code of the program the student is enrolled in.'),
  'students.term_code': RES('The code of the term the student entered or was last reported in.'),
  'students.status': RES('Where the student stands with the college: active, inactive, graduated, withdrawn or on leave.'),

  'enrollments.student_id': STUDENT_ID,
  'enrollments.term_code': RES('The code of the term the student is enrolled in.'),
  'enrollments.course_code': RES('The code of the course the student is enrolled in.'),
  'enrollments.section_code': RES('The code of the section the student is enrolled in.'),
  'enrollments.status': RES('Where the enrollment stands: enrolled, completed, dropped, withdrawn or waitlisted.'),

  'aid_awards.student_id': STUDENT_ID,
  'aid_awards.term_code': RES('The code of the term the aid award applies to.'),
  'aid_awards.award_type': RES('The kind of aid awarded, such as a grant, scholarship, loan or work study.'),
  'aid_awards.amount': RES('The amount awarded, in dollars and cents.', { unit: DEFAULT_CURRENCY }),
  'aid_awards.status': RES('Where the award stands: offered, accepted, disbursed, declined or cancelled.'),

  'grades.student_id': STUDENT_ID,
  'grades.term_code': RES('The code of the term the grade was earned in.'),
  'grades.course_code': RES('The code of the course the grade was earned in.'),
  'grades.credits': RES('The credits attempted in the course.', CREDITS),
  'grades.grade': RES('The grade the student earned, as the college reports it.'),
  'class_assignments.class_code': PUB('The code that names the class, as the Educator shows it.'),
  'class_assignments.assignment_code': PUB('The code the learning management system gives the assignment.'),
  'class_assignments.title': PUB('The title of the assignment, such as Midterm Exam.'),
  'class_assignments.points': PUB('The points the assignment is worth.', { unit: 'points' }),
  'class_grades.class_code': PUB('The code that names the class, as the Educator shows it.'),
  'class_grades.student_id': STUDENT_ID,
  'class_grades.assignment_code': PUB('The code the learning management system gives the assignment.'),
  'class_grades.grade': RES('The grade the student earned on the assignment, as a letter the college scale uses.'),
  'grades.points': RES('The quality points for the grade; the standard four point scale applies when it is blank.', { unit: 'quality points' }),

  'charges.ledger_id': PUB('The identifier of the entry in the billing system ledger.'),
  'charges.student_id': STUDENT_ID,
  'charges.term_code': RES('The code of the term the entry is billed to.'),
  'charges.kind': RES('Which way the entry moves the balance: a charge, a payment, aid or a credit.'),
  'charges.category': RES('What the entry is for, such as tuition, fees, housing or meals.'),
  'charges.description': RES('A short statement of what the entry is for.'),
  'charges.amount': RES('The size of the entry in dollars and cents, never negative; the kind gives the direction.', { unit: DEFAULT_CURRENCY }),
  'charges.posted_date': RES('The day the entry was posted to the ledger.', DATE),

  'role_assignments.staff_id': ID('The staff identifier of the person who holds the role.'),
  'role_assignments.role': RES('The platform role the person holds.'),
  'role_assignments.scope': RES('The part of the college the role covers: the whole institution, a department, a program or a course.'),
  'role_assignments.granted_date': RES('The day the role was granted.', DATE),
  'role_assignments.expires_date': RES('The day the role stops, when it has an end.', DATE),
  'role_assignments.status': RES('Where the assignment stands: active, pending approval, expired or revoked.'),

  'compliance_obligations.obligation_id': PUB('The identifier of the compliance obligation.'),
  'compliance_obligations.name': PUB('The name of the obligation as people read it.'),
  'compliance_obligations.regulation': PUB('The regulation or rule the obligation comes from.'),
  'compliance_obligations.cadence': PUB('How often the obligation falls due.'),
  'compliance_obligations.owner_id': ID('The staff identifier of the person who owns the obligation.'),
  'compliance_obligations.due_date': PUB('The day the obligation falls due.', DATE),
  'compliance_obligations.status': PUB('Where the obligation stands: open, in progress, complete or overdue.'),

  'holds.student_id': STUDENT_ID,
  'holds.hold_code': RES('The code that names the hold.'),
  'holds.hold_type': RES('The kind of hold, such as financial, academic, advising or immunization.'),
  'holds.label': RES('The short name the student sees for the hold.'),
  'holds.owner': RES('The office that placed the hold and can release it.'),
  'holds.placed_date': RES('The day the hold was placed.', DATE),
  'holds.released_date': RES('The day the hold was released.', DATE),
  'holds.blocks_registration': RES('Whether the hold stops the student registering: yes or no.'),
  'holds.status': RES('Whether the hold is active or released.'),

  'advising_relationships.student_id': STUDENT_ID,
  'advising_relationships.advisor_id': ID('The staff identifier of the advisor.'),
  'advising_relationships.kind': RES('Whether the advisor is the primary advisor or an interim one.'),
  'advising_relationships.start_date': RES('The day the advising relationship began.', DATE),
  'advising_relationships.end_date': RES('The day the advising relationship ended.', DATE),
  'advising_relationships.status': RES('Whether the advising relationship is active or ended.'),

  'transcript_requests.request_id': PUB('The identifier of the transcript request.'),
  'transcript_requests.student_id': STUDENT_ID,
  'transcript_requests.recipient': ID('Who the transcript is to be sent to, as the student named them.'),
  'transcript_requests.purpose': RES('Why the transcript was requested.'),
  'transcript_requests.status': RES('Where the request stands: requested, processing, sent or cancelled.'),
  'transcript_requests.requested_date': RES('The day the transcript was requested.', DATE),

  'release_consents.consent_id': PUB('The identifier of the release consent.'),
  'release_consents.student_id': STUDENT_ID,
  'release_consents.recipient': ID('Who the student agreed the college may release information to.'),
  'release_consents.scope': RES('What information the consent covers, such as transcript, grades, financial or advising.'),
  'release_consents.granted_date': RES('The day the student gave the consent.', DATE),
  'release_consents.expires_date': RES('The day the consent stops.', DATE),

  'id_credentials.student_id': STUDENT_ID,
  'id_credentials.card_status': RES('Where the student ID card stands, from photo pending to active, lost or disabled.'),
  'id_credentials.photo_status': RES('Where the card photo stands: missing, pending, approved or rejected.'),
  'id_credentials.issued_date': RES('The day the card was issued.', DATE),
  'id_credentials.last_sync_date': RES('The last day the card systems agreed on the card status.', DATE),

  'payment_plans.student_id': STUDENT_ID,
  'payment_plans.term_code': RES('The code of the term the payment plan covers.'),
  'payment_plans.installments': RES('How many installments the plan has.', { unit: 'installments' }),
  'payment_plans.paid_installments': RES('How many installments have been paid.', { unit: 'installments' }),
  'payment_plans.installment_amount': RES('The size of one installment in dollars and cents.', { unit: DEFAULT_CURRENCY }),
  'payment_plans.next_due_date': RES('The day the next installment falls due.', DATE),
  'payment_plans.status': RES('Where the plan stands: active, completed, defaulted or cancelled.'),

  'refunds.refund_id': PUB('The identifier of the refund.'),
  'refunds.student_id': STUDENT_ID,
  'refunds.term_code': RES('The code of the term the refund relates to.'),
  'refunds.amount': RES('The size of the refund in dollars and cents.', { unit: DEFAULT_CURRENCY }),
  'refunds.status': RES('Where the refund stands: requested, approved or sent.'),
  'refunds.method': RES('How the refund is sent: to the original payment, by bank transfer or by check. Never the account.'),
  'refunds.requested_date': RES('The day the refund was requested.', DATE),
  'refunds.expected_date': RES('The day the refund is expected to be sent.', DATE),
  'refunds.sent_date': RES('The day the refund was sent.', DATE),

  'aid_verifications.student_id': STUDENT_ID,
  'aid_verifications.aid_year': RES('The aid year the verification applies to.'),
  'aid_verifications.status': RES('Where the verification stands: pending, in review, complete or waived.'),
  'aid_verifications.requested_date': RES('The day the verification was requested.', DATE),
  'aid_verifications.documents': RES('The names of the documents asked for, separated by semicolons.'),

  'program_requirements.program_code': PUB('The code of the program the requirement belongs to.'),
  'program_requirements.requirement_code': PUB('The code that names the requirement within the program.'),
  'program_requirements.kind': PUB('The kind of requirement: core, major, general education or elective.'),
  'program_requirements.credits_needed': PUB('The number of credits the requirement asks for.', { unit: 'credits' }),
  'program_requirements.courses_needed': PUB('The number of courses the requirement asks for.', { unit: 'courses' }),

  'transfer_credits.student_id': STUDENT_ID,
  'transfer_credits.transfer_id': PUB('The identifier of the transfer, unique for the student.'),
  'transfer_credits.institution': RES('The institution the credits come from.'),
  'transfer_credits.credits': RES('The number of credits the sending institution reports.', { unit: 'credits' }),
  'transfer_credits.status': RES('Where the credits stand: awaiting evaluation, evaluated or declined.'),
  'transfer_credits.received_date': RES('The day the transcript arrived.', DATE),

  'sap_reviews.student_id': STUDENT_ID,
  'sap_reviews.term_code': RES('The code of the term the satisfactory academic progress review covers.'),
  'sap_reviews.status': RES('The outcome of the review: meets policy, needs review, warning, probation or suspension.'),
  'sap_reviews.gpa': RES('The grade point average the review used.', { unit: 'grade points' }),
  'sap_reviews.pace': RES('The completion pace the review used, as the aid office reports it.', { unit: 'as the aid office reports it' }),

  'compliance_attestations.obligation_id': PUB('The identifier of the obligation being attested.'),
  'compliance_attestations.staff_id': ID('The staff identifier of the person who attests.'),
  'compliance_attestations.status': RES('Where the attestation stands: pending, complete, overdue or waived.'),
  'compliance_attestations.completed_date': RES('The day the attestation was completed.', DATE),
})

/** The words a public declaration refuses in a description, so a description can also be shown by the entity browser. */
export const PUBLIC_DESCRIPTION_REFUSED = /\b(?:private|confidential|row|record|example|default|sample|credential|canary)\b|[<>]/i
/** Whether a description may be shown publicly: short, plain, free of the refused words and of anything value-like. */
export const publicDescription = (text) => typeof text === 'string' && text.trim() !== '' && text.length <= 240 && !PUBLIC_DESCRIPTION_REFUSED.test(text) && !/@|https?:|\d{4,}/.test(text)

const ACRONYMS = Object.freeze({ id: 'ID', gpa: 'GPA', sap: 'SAP' })
/** A column name as a person reads it: `last_name` is "Last name". */
export const labelFor = (column) => {
  const words = column.split('_').map((word) => ACRONYMS[word] || word)
  const text = words.join(' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const MONEY = /(^|_)amount$/
/** The field type the standard uses for a template column. */
const fieldTypeOf = (entityId, column) => {
  if (Object.hasOwn(COLUMN_VOCABULARIES, `${entityId}.${column.id}`)) return 'code'
  if (MONEY.test(column.id) && column.type === 'number') return 'money'
  if (column.type === 'number') return 'quantity'
  return column.type
}

const authorityOf = (entityId) => {
  const supply = ENTITY_SUPPLY[entityId]
  return `${supply.owner}, through the ${supply.source}`
}

/**
 * The entity as the design standard reads it. Every column of the template gets its metadata; a column with no entry in
 * COLUMN_METADATA is returned with the gap, so a test fails and nobody has to notice by hand.
 */
export const describeEntity = (entityId, entities = ENTITIES) => {
  const template = entities[entityId]
  const supply = ENTITY_SUPPLY[entityId]
  const traits = ENTITY_TRAITS[entityId]
  if (!template || !supply || !traits) return null
  const authority = authorityOf(entityId)
  const retention = CLASSES[traits.class].retention
  const holds = traits.personal
  return {
    id: entityId,
    title: template.title,
    description: ENTITY_SUMMARY[entityId],
    templateVersion: TEMPLATE_VERSION,
    owner: supply.owner,
    source: supply.source,
    supply: supply.kind,
    businessKeys: [...template.key],
    holdsPersonalData: holds,
    changesOverTime: traits.changes,
    lifecycle: { states: [...traits.lifecycle] },
    envelope: [...STORE_ENVELOPE],
    effective: { from: traits.effective.from ?? null, to: traits.effective.to ?? null },
    dataClass: traits.class,
    fields: template.columns.map((column) => {
      const meta = COLUMN_METADATA[`${entityId}.${column.id}`]
      const type = fieldTypeOf(entityId, column)
      const vocabulary = COLUMN_VOCABULARIES[`${entityId}.${column.id}`]
      return {
        id: column.id,
        type,
        label: labelFor(column.id),
        ...(meta ?? {}),
        ...(vocabulary ? { vocabulary } : {}),
        ...(type === 'money' ? { unit: DEFAULT_CURRENCY } : {}),
        authority,
        retention,
        required: Boolean(column.required),
      }
    }),
  }
}

export const describeAllEntities = (entities = ENTITIES) => Object.keys(entities).map((id) => describeEntity(id, entities))

/**
 * The effective dates an entity declares: the effective-from and effective-to day of a stored record, taken
 * from the entity's own columns. A missing or empty column gives null, and the store then uses the day of the load.
 */
export const effectiveDatesFor = (entityId, values = {}) => {
  const traits = ENTITY_TRAITS[entityId]
  if (!traits) return { from: null, to: null }
  const take = (column) => (column && typeof values[column] === 'string' && values[column] ? values[column] : null)
  return { from: take(traits.effective.from), to: take(traits.effective.to) }
}
