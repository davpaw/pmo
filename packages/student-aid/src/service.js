import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const STUDENT_AID_WORKSPACE_ID = 'student-aid'

const DAY = 86400000

/**
 * Where an award stands for the student. Disbursement waits on acceptance and,
 * while a verification is open, on the documents it asks for.
 */
const awardState = (award, verificationOpen) => {
  if (award.status === 'disbursed') return { state: 'disbursed', reason: 'Paid to the student account.' }
  if (award.status === 'declined') return { state: 'declined', reason: 'The student declined this award.' }
  if (award.status === 'unknown') return { state: 'unknown', reason: 'The aid office has this award with a status the portal does not recognise. Ask the aid office.' }
  if (award.status === 'offered') return { state: 'not-accepted', reason: 'Waiting for the student to accept or decline.' }
  return verificationOpen
    ? { state: 'delayed', reason: 'Accepted, but aid verification documents are still open.' }
    : { state: 'ready', reason: 'Accepted and ready to disburse.' }
}

/** A reduced amount must be a whole number of cents, above zero and below the offered amount. */
export const validateLoanReduction = (award, amountCents) => {
  const errors = []
  if (!award || award.type !== 'Loan') errors.push('Only a loan can be reduced.')
  else if (!Number.isInteger(amountCents) || amountCents <= 0) errors.push('The amount must be a whole number of cents above zero.')
  else if (amountCents >= award.amountCents) errors.push('The reduced amount must be below the offered amount.')
  return errors
}

export const createStudentAidService = (dataset = defaultDataset()) => {
  const base = createServiceFacade(STUDENT_AID_WORKSPACE_ID, dataset)
  const { aidAwards, aidVerifications, students } = base.tables
  const asOf = Date.parse(dataset.meta.asOf)
  const known = (id) => students.some((student) => student.id === id)
  const openVerification = (studentId) => aidVerifications.filter((item) => item.studentId === studentId && item.status === 'pending')
  const pub = (award) => ({ id: award.id, aidYear: award.aidYear, type: award.type, name: award.name, amountCents: award.amountCents, status: award.status })

  return Object.freeze({
    ...base,
    awardsFor: (studentId) => aidAwards.filter((award) => award.studentId === studentId).map(pub),
    verificationsFor: (studentId) => openVerification(studentId).map((item) => ({ aidYear: item.aidYear, documents: [...item.documents], requestedAt: item.requestedAt })),
    /** What the student received and what is still pending, by award. */
    summary: (studentId) => {
      if (!known(studentId)) return null
      const awards = aidAwards.filter((award) => award.studentId === studentId).map(pub)
      const sum = (statuses) => awards.filter((award) => statuses.includes(award.status)).reduce((total, award) => total + award.amountCents, 0)
      const verifications = openVerification(studentId)
      return {
        studentId, awards,
        receivedCents: sum(['accepted', 'disbursed']),
        disbursedCents: sum(['disbursed']),
        pending: [
          ...awards.filter((award) => award.status === 'offered').map((award) => ({ kind: 'award-decision', label: `${award.name} is waiting for your decision.` })),
          ...awards.filter((award) => award.status === 'unknown').map((award) => ({ kind: 'status-unclear', label: `${award.name} has a status the portal does not recognise; ask the aid office.` })),
          ...verifications.flatMap((item) => item.documents.map((document) => ({ kind: 'verification', label: `${document} is needed for verification.` }))),
        ],
      }
    },
    /** When and whether each award reaches the account, and why one is delayed. */
    disbursement: (studentId) => {
      if (!known(studentId)) return null
      const open = openVerification(studentId).length > 0
      return {
        studentId, verificationOpen: open,
        awards: aidAwards.filter((award) => award.studentId === studentId).map((award) => ({ ...pub(award), ...awardState(award, open) })),
      }
    },
    awardOf: (studentId, awardId) => aidAwards.find((award) => award.studentId === studentId && award.id === awardId) || null,
    /** Counts only: what is waiting, and how long the oldest verification has waited. */
    backlog: () => {
      const pending = aidVerifications.filter((item) => item.status === 'pending')
      const oldest = pending.reduce((max, item) => Math.max(max, Math.floor((asOf - Date.parse(item.requestedAt)) / DAY)), 0)
      const byStatus = {}
      for (const award of aidAwards) byStatus[award.status] = (byStatus[award.status] || 0) + 1
      return { verificationsPending: pending.length, oldestVerificationDays: oldest, awardsByStatus: byStatus }
    },
  })
}

/** Read handlers for the platform API; a student reaches only their own aid. */
export const createStudentAidReadHandlers = (service = createStudentAidService()) => Object.freeze({
  'highered.student-aid.aid-summary': ({ subject }) => {
    const summary = service.summary(subject)
    return summary ? { found: true, ...summary } : { found: false, message: 'No aid record is on file for this person.' }
  },
  'highered.student-aid.disbursement': ({ subject }) => {
    const result = service.disbursement(subject)
    return result ? { found: true, ...result } : { found: false, message: 'No aid record is on file for this person.' }
  },
})
