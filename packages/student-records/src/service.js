import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const RECORDS_WORKSPACE_ID = 'records'

/** Grades that carry quality points; W is shown but never counted. */
const COUNTED = (row) => row.grade !== 'W' && Number.isFinite(row.points)

const round2 = (value) => Math.round(value * 100) / 100

const gpa = (rows) => {
  const counted = rows.filter(COUNTED)
  const credits = counted.reduce((total, row) => total + row.credits, 0)
  return credits ? round2(counted.reduce((total, row) => total + row.points * row.credits, 0) / credits) : null
}

const parseBoolean = (value) => value === true || value === 'true' || value === 1 || value === '1'

export const createRecordsService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(RECORDS_WORKSPACE_ID, dataset)
  const { transcripts, transcriptRequests, releaseConsents, students } = base.tables
  const asOf = Date.parse(dataset.meta.asOf)
  const student = (id) => students.find((item) => item.id === id) || null

  return Object.freeze({
    ...base,
    /** Public directory entries are limited to the institution’s designated fields. */
    directory: () => students
      .filter((member) => !parseBoolean(member.directoryOptOut))
      .map((member) => ({
        name: {
          first: String(member.name?.first ?? ''),
          last: String(member.name?.last ?? ''),
          ...(member.name?.preferred ? { preferred: String(member.name.preferred) } : {}),
        },
        status: String(member.status ?? '').toLowerCase(),
        program: String(member.major ?? member.program ?? member.school ?? ''),
      })),
    /** An unofficial transcript for one student: courses by term, term and cumulative GPA. */
    transcript: (studentId) => {
      const person = student(studentId)
      if (!person) return null
      const rows = transcripts.filter((row) => row.studentId === studentId)
      const terms = [...new Set(rows.map((row) => row.term))].sort()
      return {
        studentId, official: false, major: person.major,
        terms: terms.map((term) => {
          const inTerm = rows.filter((row) => row.term === term)
          return { term, gpa: gpa(inTerm), credits: inTerm.filter((row) => row.grade !== 'W').reduce((total, row) => total + row.credits, 0), courses: inTerm.map((row) => ({ courseId: row.courseId, credits: row.credits, grade: row.grade })) }
        }),
        cumulativeGpa: gpa(rows),
        creditsAttempted: rows.reduce((total, row) => total + row.credits, 0),
      }
    },
    /**
     * Attendance for one student, by section, from an `attendance` table of { studentId, sectionId, date, status } rows
     * (status present, absent, late or excused). The demonstration data has no such table, so this is null until a
     * college publishes one; nothing is estimated or made up in its place.
     */
    attendanceFor: (studentId) => {
      const rows = base.tables.attendance
      if (!Array.isArray(rows)) return null
      const mine = rows.filter((row) => row.studentId === studentId)
      const sections = [...new Set(mine.map((row) => row.sectionId))].sort().map((sectionId) => {
        const inSection = mine.filter((row) => row.sectionId === sectionId)
        const count = (status) => inSection.filter((row) => row.status === status).length
        return { sectionId, sessions: inSection.length, present: count('present'), absent: count('absent'), late: count('late'), excused: count('excused') }
      })
      const recent = [...mine].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 10).map((row) => ({ sectionId: row.sectionId, date: row.date, status: row.status }))
      return { sections, recent }
    },
    requestsFor: (studentId) => transcriptRequests.filter((item) => item.studentId === studentId)
      .map((item) => ({ id: item.id, recipient: item.recipient, purpose: item.purpose, status: item.status, requestedAt: item.requestedAt })),
    /** One request with its owner and identity check, for the executor that carries out an approved request; never a read handler. */
    requestRecord: (id) => {
      const item = transcriptRequests.find((row) => row.id === id)
      return item ? { id: item.id, studentId: item.studentId, recipient: item.recipient, purpose: item.purpose, identityCheck: item.identityCheck, status: item.status } : null
    },
    /** Who may see this student's record: each release, its scope, and whether it is still in force. */
    releasesFor: (studentId) => releaseConsents.filter((item) => item.studentId === studentId)
      .map((item) => ({ id: item.id, recipient: item.recipient, scope: item.scope, expiresAt: item.expiresAt, active: Date.parse(item.expiresAt) > asOf })),
    /** Open requests by status and how many have waited longer than the limit: counts, no names. */
    requestBacklog: ({ staleAfterDays = 5 } = {}) => {
      const byStatus = {}
      for (const item of transcriptRequests) byStatus[item.status] = (byStatus[item.status] || 0) + 1
      const stale = transcriptRequests.filter((item) => item.status !== 'sent' && (asOf - Date.parse(item.requestedAt)) / 86400000 > staleAfterDays).length
      return { byStatus, stale, staleAfterDays }
    },
    releaseSummary: () => ({
      active: releaseConsents.filter((item) => Date.parse(item.expiresAt) > asOf).length,
      expired: releaseConsents.filter((item) => Date.parse(item.expiresAt) <= asOf).length,
      byRecipient: releaseConsents.reduce((counts, item) => ({ ...counts, [item.recipient]: (counts[item.recipient] || 0) + 1 }), {}),
    }),
  })
}

/** Read handlers for the platform API: a student reaches only their own record; the platform resolves `subject`. */
export const createRecordsReadHandlers = (service = createRecordsService()) => Object.freeze({
  'highered.records.directory': () => ({ found: true, entries: service.directory() }),
  'highered.records.transcript': ({ subject }) => {
    const transcript = service.transcript(subject)
    if (!transcript) return { found: false, message: 'No academic record is on file for this person.' }
    return { found: true, ...transcript, requests: service.requestsFor(subject), releases: service.releasesFor(subject) }
  },
  /** A student sees their own; the platform resolves `subject` and decides who else may ask. Reads only. */
  'highered.records.attendance': ({ subject, query }) => {
    if (!service.transcript(subject)) return { found: false, message: 'No academic record is on file for this person.' }
    const attendance = service.attendanceFor(subject)
    if (!attendance) return { found: false, message: 'Attendance is not recorded in the data yet, so there is nothing to show.' }
    const section = typeof query?.section === 'string' ? query.section.slice(0, 40) : ''
    const sections = section ? attendance.sections.filter((item) => item.sectionId === section) : attendance.sections
    if (!sections.length) return { found: false, message: section ? 'No attendance is recorded for that section.' : 'No attendance is recorded for this person yet.' }
    return { found: true, sections, recent: section ? attendance.recent.filter((row) => row.sectionId === section) : attendance.recent }
  },
})
