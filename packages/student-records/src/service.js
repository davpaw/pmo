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

export const createRecordsService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(RECORDS_WORKSPACE_ID, dataset)
  const { transcripts, transcriptRequests, releaseConsents, students } = base.tables
  const asOf = Date.parse(dataset.meta.asOf)
  const student = (id) => students.find((item) => item.id === id) || null

  return Object.freeze({
    ...base,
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
    requestsFor: (studentId) => transcriptRequests.filter((item) => item.studentId === studentId)
      .map((item) => ({ id: item.id, recipient: item.recipient, purpose: item.purpose, status: item.status, requestedAt: item.requestedAt })),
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
  'highered.records.transcript': ({ subject }) => {
    const transcript = service.transcript(subject)
    if (!transcript) return { found: false, message: 'No academic record is on file for this person.' }
    return { found: true, ...transcript, requests: service.requestsFor(subject), releases: service.releasesFor(subject) }
  },
})
