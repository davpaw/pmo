/**
 * Ed-Fi ODS/API (Data Standard 4.x) records -> the platform's onboarding entity rows.
 *
 * The output columns are the ones the onboarding templates use (terms, students, sections,
 * enrollments), so a row from the SIS and a row from a CSV export are the same shape.
 * Nothing here reads a network or a file: it takes the lists a client returned.
 *
 * Mapping decisions a college may want to change are named below, not buried:
 *  - term code:        `<year of the session's begin date><FA|SP|SU|WI>`, from the term descriptor or session name
 *  - student term:     the term in effect on `asOf` (else the latest term that ended before it)
 *  - student status:   `active`, or `inactive`/`graduated` once an exit date on or before `asOf` exists
 *  - program:          the open program association, preferring a Major
 *  - enrollment status `enrolled` until the association's end date passes, then `completed`
 */

const META_FIELDS = Object.freeze(['id', '_etag', '_lastModifiedDate', 'link'])

/**
 * For each entity: the Ed-Fi source of every column and the source fields it reads. A mapping report
 * is computed from this, so the report cannot disagree with what the code reads.
 */
export const EDFI_FIELD_MAP = Object.freeze({
  terms: {
    driver: 'sessions',
    columns: {
      term_code: ['sessions.beginDate', 'sessions.termDescriptor', 'sessions.sessionName'],
      name: ['sessions.sessionName'],
      start_date: ['sessions.beginDate'],
      end_date: ['sessions.endDate'],
    },
    consumes: { sessions: ['beginDate', 'endDate', 'termDescriptor', 'sessionName', 'schoolReference', 'schoolYearTypeReference'] },
  },
  students: {
    driver: 'students',
    columns: {
      student_id: ['students.studentUniqueId'],
      first_name: ['students.firstName'],
      last_name: ['students.lastSurname'],
      email: ['studentEducationOrganizationAssociations.electronicMails'],
      program_code: ['studentProgramAssociations.programReference.programName'],
      term_code: ['sessions (term in effect on the as-of date)'],
      status: ['studentSchoolAssociations.exitWithdrawDate', 'studentSchoolAssociations.exitWithdrawTypeDescriptor'],
    },
    consumes: {
      students: ['studentUniqueId', 'firstName', 'lastSurname'],
      studentEducationOrganizationAssociations: ['studentReference', 'electronicMails'],
      studentSchoolAssociations: ['studentReference', 'entryDate', 'exitWithdrawDate', 'exitWithdrawTypeDescriptor'],
      studentProgramAssociations: ['studentReference', 'programReference', 'programTypeDescriptor', 'beginDate', 'endDate'],
    },
  },
  sections: {
    driver: 'sections',
    columns: {
      term_code: ['sections.courseOfferingReference.sessionName', 'sessions'],
      course_code: ['sections.courseOfferingReference.localCourseCode'],
      section_code: ['sections.sectionIdentifier'],
    },
    consumes: { sections: ['sectionIdentifier', 'courseOfferingReference'] },
  },
  enrollments: {
    driver: 'studentSectionAssociations',
    columns: {
      student_id: ['studentSectionAssociations.studentReference.studentUniqueId'],
      term_code: ['studentSectionAssociations.sectionReference.sessionName', 'sessions'],
      course_code: ['studentSectionAssociations.sectionReference.localCourseCode'],
      section_code: ['studentSectionAssociations.sectionReference.sectionIdentifier'],
      status: ['studentSectionAssociations.endDate'],
    },
    consumes: { studentSectionAssociations: ['studentReference', 'sectionReference', 'beginDate', 'endDate'] },
  },
})

/** Resources each entity needs, so a sync reads only what it uses. */
export const RESOURCES_FOR = Object.freeze({
  terms: ['sessions'],
  students: ['students', 'studentEducationOrganizationAssociations', 'studentSchoolAssociations', 'studentProgramAssociations', 'sessions'],
  sections: ['sections', 'sessions'],
  enrollments: ['studentSectionAssociations', 'sessions'],
})

const text = (value) => (value === undefined || value === null ? '' : String(value).trim())
const descriptorName = (descriptor) => text(descriptor).split('#').pop()
const isoDate = (value) => (/^\d{4}-\d{2}-\d{2}/.test(text(value)) ? text(value).slice(0, 10) : '')
const TERM_ABBREVIATIONS = [[/fall|autumn/i, 'FA'], [/spring/i, 'SP'], [/summer/i, 'SU'], [/winter/i, 'WI']]

export const termCodeFor = (session = {}) => {
  const year = isoDate(session.beginDate).slice(0, 4)
  const label = `${descriptorName(session.termDescriptor)} ${text(session.sessionName)}`
  const abbreviation = TERM_ABBREVIATIONS.find(([pattern]) => pattern.test(label))?.[1]
  return year && abbreviation ? `${year}${abbreviation}` : ''
}

const sessionKey = (schoolId, schoolYear, sessionName) => `${text(schoolId)}|${text(schoolYear)}|${text(sessionName)}`
const sessionKeyOf = (session) => sessionKey(session.schoolReference?.schoolId, session.schoolYearTypeReference?.schoolYear, session.sessionName)
const sessionKeyOfReference = (reference = {}) => sessionKey(reference.schoolId, reference.schoolYear, reference.sessionName)

/** @returns {{ rows: object[], byKey: Map<string,string>, list: Array<{ code: string, start: string, end: string }> }} */
const termsFrom = (sessions = []) => {
  const byKey = new Map()
  const seenCodes = new Set()
  const list = []
  const rows = []
  sessions.forEach((session, index) => {
    const code = termCodeFor(session)
    if (code) byKey.set(sessionKeyOf(session), code)
    const issues = code ? [] : [{ column: 'term_code', code: 'unresolved_reference' }]
    // The same term at two schools is one term for the institution.
    if (code && seenCodes.has(code)) return
    if (code) {
      seenCodes.add(code)
      list.push({ code, start: isoDate(session.beginDate), end: isoDate(session.endDate) })
    }
    rows.push({ position: index + 1, values: { term_code: code, name: text(session.sessionName), start_date: isoDate(session.beginDate), end_date: isoDate(session.endDate) }, issues })
  })
  return { rows, byKey, list }
}

const termInEffect = (terms, asOf) => {
  const day = isoDate(asOf)
  const current = terms.find((term) => term.start && term.end && term.start <= day && day <= term.end)
  if (current) return current.code
  const past = terms.filter((term) => term.end && term.end < day).sort((a, b) => (a.end < b.end ? 1 : -1))
  return past[0]?.code ?? ''
}

const studentId = (record) => text(record?.studentReference?.studentUniqueId)

const statusFrom = (association, asOf) => {
  if (!association) return ''
  const exit = isoDate(association.exitWithdrawDate)
  if (!exit || exit > isoDate(asOf)) return 'active'
  return /graduat|complet/i.test(descriptorName(association.exitWithdrawTypeDescriptor)) ? 'graduated' : 'inactive'
}

const mapStudents = ({ students = [], studentEducationOrganizationAssociations = [], studentSchoolAssociations = [], studentProgramAssociations = [] }, terms, asOf) => {
  const emails = new Map()
  for (const association of studentEducationOrganizationAssociations) {
    const id = studentId(association)
    const address = (association.electronicMails ?? []).map((mail) => text(mail?.electronicMailAddress)).find(Boolean)
    if (id && address && !emails.has(id)) emails.set(id, address)
  }
  const latestSchool = new Map()
  for (const association of studentSchoolAssociations) {
    const id = studentId(association)
    const current = latestSchool.get(id)
    if (id && (!current || isoDate(association.entryDate) > isoDate(current.entryDate))) latestSchool.set(id, association)
  }
  const day = isoDate(asOf)
  const programs = new Map()
  for (const association of studentProgramAssociations) {
    const id = studentId(association)
    const end = isoDate(association.endDate)
    const name = text(association.programReference?.programName)
    if (!id || !name || (end && end < day)) continue
    const major = /major|degree/i.test(descriptorName(association.programReference?.programTypeDescriptor))
    const current = programs.get(id)
    if (!current || (major && !current.major)) programs.set(id, { name, major })
  }
  const term = termInEffect(terms, asOf)
  return students.map((student, index) => {
    const id = text(student.studentUniqueId)
    const issues = []
    if (!term) issues.push({ column: 'term_code', code: 'unresolved_reference' })
    return {
      position: index + 1,
      values: {
        student_id: id,
        first_name: text(student.firstName),
        last_name: text(student.lastSurname),
        email: emails.get(id) ?? '',
        program_code: programs.get(id)?.name ?? '',
        term_code: term,
        status: statusFrom(latestSchool.get(id), asOf),
      },
      issues,
    }
  })
}

const resolveTerm = (reference, byKey, issues) => {
  const code = byKey.get(sessionKeyOfReference(reference)) ?? ''
  if (!code) issues.push({ column: 'term_code', code: 'unresolved_reference' })
  return code
}

const mapSections = ({ sections = [] }, byKey) => sections.map((section, index) => {
  const issues = []
  const reference = section.courseOfferingReference ?? {}
  return {
    position: index + 1,
    values: { term_code: resolveTerm(reference, byKey, issues), course_code: text(reference.localCourseCode), section_code: text(section.sectionIdentifier) },
    issues,
  }
})

const mapEnrollments = ({ studentSectionAssociations = [] }, byKey, asOf, knownStudents) => studentSectionAssociations.map((association, index) => {
  const issues = []
  const reference = association.sectionReference ?? {}
  const id = studentId(association)
  if (knownStudents && id && !knownStudents.has(id)) issues.push({ column: 'student_id', code: 'unresolved_reference' })
  const end = isoDate(association.endDate)
  return {
    position: index + 1,
    values: {
      student_id: id,
      term_code: resolveTerm(reference, byKey, issues),
      course_code: text(reference.localCourseCode),
      section_code: text(reference.sectionIdentifier),
      status: end && end < isoDate(asOf) ? 'completed' : 'enrolled',
    },
    issues,
  }
})

/**
 * What was read from which field, and how often each column ended up filled. Field and column names
 * and counts only: no values.
 */
const mappingReport = (entity, rows, resources) => {
  const map = EDFI_FIELD_MAP[entity]
  const columns = Object.entries(map.columns).map(([column, from]) => {
    const filled = rows.filter((row) => row.values[column] !== '' && row.values[column] !== undefined).length
    return { column, from, filled, empty: rows.length - filled }
  })
  const ignoredFields = {}
  for (const [resource, consumed] of Object.entries(map.consumes)) {
    const seen = new Set((resources[resource] ?? []).flatMap((record) => Object.keys(record ?? {})))
    const ignored = [...seen].filter((name) => !consumed.includes(name) && !META_FIELDS.includes(name)).sort()
    if (ignored.length) ignoredFields[resource] = ignored
  }
  return {
    entity,
    standard: 'Ed-Fi ODS/API, Data Standard 4.x',
    driver: map.driver,
    source: (resources[map.driver] ?? []).length,
    rows: rows.length,
    columns,
    ignoredFields,
  }
}

/**
 * @param {Record<string, object[]>} resources lists by Ed-Fi resource name, as a client returns them
 * @param {{ entities?: string[], asOf: string, knownStudents?: Set<string> }} options
 * @returns {Record<string, { rows: Array<{ position: number, values: object, issues: object[] }>, report: object }>}
 */
export const mapEdFi = (resources, { entities = Object.keys(EDFI_FIELD_MAP), asOf, knownStudents } = {}) => {
  if (!isoDate(asOf)) throw new RangeError('asOf must be a date (YYYY-MM-DD)')
  const terms = termsFrom(resources.sessions)
  const out = {}
  for (const entity of entities) {
    if (!EDFI_FIELD_MAP[entity]) throw new RangeError(`Unknown entity ${String(entity).slice(0, 40)}`)
    const rows = entity === 'terms' ? terms.rows
      : entity === 'students' ? mapStudents(resources, terms.list, asOf)
        : entity === 'sections' ? mapSections(resources, terms.byKey)
          : mapEnrollments(resources, terms.byKey, asOf, knownStudents)
    out[entity] = { rows, report: mappingReport(entity, rows, resources) }
  }
  return out
}
