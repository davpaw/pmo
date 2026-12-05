import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

export const STUDENT_AID_WORKSPACE_ID = 'student-aid'

const DAY = 86400000

/** Aid is scheduled to reach the account this many days before a term starts, unless the college publishes a date. */
export const DISBURSEMENT_LEAD_DAYS = 10

/** July to June, the usual aid year: a term starting in October 2026 is in 2026-27. */
const aidYearOfDate = (start) => {
  const date = new Date(`${start}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  const first = date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1
  return `${first}-${String(first + 1).slice(-2)}`
}
const nextAidYear = (year) => {
  const first = Number(String(year).slice(0, 4))
  return Number.isInteger(first) ? `${first + 1}-${String(first + 2).slice(-2)}` : null
}
const day = (ms) => new Date(ms).toISOString().slice(0, 10)

/** Aid a student must keep earning, and so the only aid a later year can be modeled from. */
const RENEWABLE = ['Scholarship', 'Grant']

/**
 * Where an award stands for the student. Disbursement waits on acceptance and,
 * while a verification is open, on the documents it asks for.
 */
const awardState = (award, verificationOpen) => {
  if (award.status === 'disbursed') return { state: 'disbursed', reason: 'Paid to the student account.' }
  if (award.status === 'held') return { state: 'held', reason: 'The aid office has placed this award on hold.' }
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

export const createStudentAidService = (dataset = defaultDataset(), { leadDays = DISBURSEMENT_LEAD_DAYS } = {}) => {
  const base = createServiceFacade(STUDENT_AID_WORKSPACE_ID, dataset)
  const { aidAwards, aidVerifications, students } = base.tables
  const asOf = Date.parse(dataset.meta.asOf)
  const known = (id) => students.some((student) => student.id === id)
  const openVerification = (studentId) => aidVerifications.filter((item) => item.studentId === studentId && item.status === 'pending')
  const pub = (award) => ({ id: award.id, aidYear: award.aidYear, type: award.type, name: award.name, amountCents: award.amountCents, status: award.status })
  const terms = Array.isArray(base.tables.terms) ? base.tables.terms : []
  const ledger = Array.isArray(base.tables.accountLedger) ? base.tables.accountLedger : []
  const today = day(asOf)

  /**
   * When the award reaches, or reached, the account, and how that is known. A date the college published wins; a
   * paid award shows the day the ledger posted the aid; otherwise the date is scheduled from the next term start
   * in the award's aid year, and is null (with the reason) while the award waits on the student or on documents.
   */
  const dateFor = (award, state) => {
    if (award.disbursesOn) return { expectedOn: award.disbursesOn, dateBasis: 'published', late: state !== 'disbursed' && award.disbursesOn < today }
    if (state === 'disbursed') {
      const posted = ledger.filter((row) => row.studentId === award.studentId && row.kind === 'aid').map((row) => String(row.postedAt).slice(0, 10)).sort().pop()
      return posted ? { expectedOn: posted, dateBasis: 'posted', late: false } : { expectedOn: null, dateBasis: 'not-recorded', late: false }
    }
    if (state === 'not-accepted') return { expectedOn: null, dateBasis: 'after-decision', late: false }
    if (state === 'delayed') return { expectedOn: null, dateBasis: 'after-documents', late: false }
    if (state !== 'ready') return { expectedOn: null, dateBasis: 'none', late: false }
    const scheduled = terms.filter((term) => aidYearOfDate(term.start) === award.aidYear)
      .map((term) => day(Date.parse(`${term.start}T00:00:00Z`) - leadDays * DAY)).sort()
    if (!scheduled.length) return { expectedOn: null, dateBasis: 'no-term', late: false }
    const upcoming = scheduled.find((date) => date >= today)
    return { expectedOn: upcoming ?? scheduled[scheduled.length - 1], dateBasis: 'scheduled', late: !upcoming }
  }

  const service = Object.freeze({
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
        awards: aidAwards.filter((award) => award.studentId === studentId).map((award) => {
          const state = awardState(award, open)
          return { ...pub(award), ...state, ...dateFor(award, state.state) }
        }),
      }
    },
    /**
     * Aid by aid year, what is borrowed to date, and one year ahead modeled from the awards that renew. The year ahead
     * is never a promise: renewal depends on the student's academic progress, and loans are not carried forward.
     */
    multiYear: (studentId) => {
      if (!known(studentId)) return null
      const awards = aidAwards.filter((award) => award.studentId === studentId)
      const years = [...new Set(awards.map((award) => award.aidYear))].sort().map((aidYear) => {
        const list = awards.filter((award) => award.aidYear === aidYear)
        const byKind = {}
        for (const award of list.filter((item) => item.status !== 'declined')) byKind[award.type] = (byKind[award.type] || 0) + award.amountCents
        return { aidYear, totalCents: Object.values(byKind).reduce((total, cents) => total + cents, 0), byKind, awards: list.map(pub) }
      })
      const latest = years[years.length - 1]
      const renewable = latest ? latest.awards.filter((award) => RENEWABLE.includes(award.type) && award.status !== 'declined') : []
      return {
        studentId, years,
        loanToDateCents: years.reduce((total, year) => total + (year.byKind.Loan || 0), 0),
        outlook: renewable.length ? [{
          aidYear: nextAidYear(latest.aidYear), basis: 'modeled',
          ifRenewedCents: renewable.reduce((total, award) => total + award.amountCents, 0),
          renewableAwards: renewable.map((award) => ({ id: award.id, name: award.name, type: award.type, amountCents: award.amountCents })),
          condition: 'Each award renews only while the student meets its renewal terms.',
        }] : [],
      }
    },
    /** Counts only: where awards stand and when they are expected, across every student. No names. */
    disbursementOverview: () => {
      const verificationOpen = new Set(aidVerifications.filter((item) => item.status === 'pending').map((item) => item.studentId))
      const byState = {}
      const byDateBasis = {}
      let late = 0
      let next = null
      for (const award of aidAwards) {
        const state = awardState(award, verificationOpen.has(award.studentId))
        const dated = dateFor(award, state.state)
        byState[state.state] = (byState[state.state] || 0) + 1
        byDateBasis[dated.dateBasis] = (byDateBasis[dated.dateBasis] || 0) + 1
        if (dated.late) late += 1
        if (state.state !== 'disbursed' && dated.expectedOn && dated.expectedOn >= today && (!next || dated.expectedOn < next)) next = dated.expectedOn
      }
      return { asOf: today, awards: aidAwards.length, byState, byDateBasis, late, nextExpectedOn: next }
    },
    /** Counts and totals only: aid by aid year, loans to date, and what one year ahead would be if renewable aid renews. */
    multiYearOverview: () => {
      const byYear = new Map()
      let loanToDateCents = 0
      let ifRenewedCents = 0
      let withOutlook = 0
      const students = new Set(aidAwards.map((award) => award.studentId))
      for (const award of aidAwards.filter((item) => item.status !== 'declined')) {
        const row = byYear.get(award.aidYear) || { aidYear: award.aidYear, awards: 0, totalCents: 0 }
        row.awards += 1
        row.totalCents += award.amountCents
        byYear.set(award.aidYear, row)
        if (award.type === 'Loan') loanToDateCents += award.amountCents
      }
      for (const studentId of students) {
        const plan = service.multiYear(studentId)
        const outlook = plan.outlook[0]
        if (outlook) { withOutlook += 1; ifRenewedCents += outlook.ifRenewedCents }
      }
      return { students: students.size, years: [...byYear.values()].sort((a, b) => a.aidYear.localeCompare(b.aidYear)), loanToDateCents, withOutlook, ifRenewedCents, basis: 'modeled' }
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
  return service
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
  /** The same answer as `disbursement`, reduced to when each award is expected and whether it is late. */
  'highered.student-aid.disbursement-dates': ({ subject }) => {
    const result = service.disbursement(subject)
    if (!result) return { found: false, message: 'No aid record is on file for this person.' }
    return { found: true, studentId: result.studentId, awards: result.awards.map((award) => ({ id: award.id, name: award.name, aidYear: award.aidYear, state: award.state, expectedOn: award.expectedOn, dateBasis: award.dateBasis, late: award.late })) }
  },
  /** Aid by aid year and one year modeled ahead. The year ahead is never a promise. */
  'highered.student-aid.multi-year-plan': ({ subject }) => {
    const result = service.multiYear(subject)
    return result ? { found: true, ...result } : { found: false, message: 'No aid record is on file for this person.' }
  },
})
