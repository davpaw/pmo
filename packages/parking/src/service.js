import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'
import { CAMPUS_RULE_LIMITS, DEFAULT_CAMPUS_RULES } from '../../../src/contracts/campus-policies.js'

export const PARKING_WORKSPACE_ID = 'parking'

/** A lot at or over this share full is called crowded. */
export const DEFAULT_PARKING_RULE = Object.freeze({ crowdedPct: 90 })
export const PARKING_RULE_LIMITS = Object.freeze({ crowdedPct: Object.freeze({ min: 70, max: 100 }) })

export const validateParkingRule = (rule) => {
  const { min, max } = PARKING_RULE_LIMITS.crowdedPct
  return !Number.isInteger(rule?.crowdedPct) || rule.crowdedPct < min || rule.crowdedPct > max
    ? [`A lot is called crowded between ${min} and ${max} whole percent full.`]
    : []
}

export const applyParkingRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateParkingRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

/** Lots and the rule applied to them; lots are places, so they are named. */
export const lotAvailability = (lots, rule = DEFAULT_PARKING_RULE) => {
  const rows = lots.map((lot) => ({
    id: lot.id, name: lot.name, permitType: lot.permitType, capacity: lot.capacity, occupancyPct: lot.occupancyPct,
    spacesLeft: Math.max(0, Math.round(lot.capacity * (1 - lot.occupancyPct / 100))), crowded: lot.occupancyPct >= rule.crowdedPct,
  }))
  return { lots: rows, crowded: rows.filter((row) => row.crowded).length, crowdedPct: rule.crowdedPct }
}

/**
 * Whether a permit opens the gate of a lot at a moment. The answer is a reason code and, for a closure, its name; it never
 * carries the holder. A permit works in its own lot and in any lot of the same permit type; a pending or waitlisted permit
 * does not work; a lot named by a restriction that is in force is closed to permits.
 */
export const GATE_REASONS = Object.freeze(['ok', 'no-permit', 'not-active', 'wrong-lot', 'restricted', 'unknown-lot'])

export const gateDecision = ({ permit, lotId, at }, { lots = [], restrictions = [] } = {}) => {
  const lot = lots.find((item) => item.id === lotId)
  if (!lot) return { allowed: false, reason: 'unknown-lot' }
  if (!permit) return { allowed: false, reason: 'no-permit' }
  if (permit.status !== 'active') return { allowed: false, reason: 'not-active' }
  const own = lots.find((item) => item.id === permit.lotId)
  if (permit.lotId !== lotId && (!own || own.permitType !== lot.permitType)) return { allowed: false, reason: 'wrong-lot' }
  const now = Date.parse(at)
  const closure = restrictions.find((item) => item.lotIds.includes(lotId) && Date.parse(item.startsAt) <= now && now < Date.parse(item.endsAt))
  if (closure) return { allowed: false, reason: 'restricted', restriction: closure.name }
  return { allowed: true, reason: 'ok' }
}

/**
 * Citations carry a fine from a schedule, a late fee after a grace period, and the payments made. All amounts are whole
 * cents. A payment is recorded here and handed to Finance as a posting; Parking does not write to the student account.
 */
export const FINE_SCHEDULE = Object.freeze({ 'no-permit': 7500, 'expired-permit': 5000, 'wrong-lot': 4000, 'restricted-area': 10000 })
export const DEFAULT_FINE_RULE = DEFAULT_CAMPUS_RULES.fine
export const FINE_RULE_LIMITS = CAMPUS_RULE_LIMITS.fine
export const FINE_POSTING_EVENT = 'parking.fine_paid'

export const validateFineRule = (rule) => Object.entries(FINE_RULE_LIMITS)
  .filter(([key, { min, max }]) => !Number.isInteger(rule?.[key]) || rule[key] < min || rule[key] > max)
  .map(([key, { min, max }]) => `${key} is a whole number from ${min} to ${max}.`)

export const applyFineRuleChange = (current, patch = {}) => {
  const next = { ...current, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key in current)) }
  const errors = validateFineRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

const DAY = 86400000

/** What is owed on a citation at a date: the fine, any late fee, what was paid, and the balance. A waived citation owes nothing. */
export const fineBalance = (citation, asOf, rule = DEFAULT_FINE_RULE) => {
  const fine = FINE_SCHEDULE[citation.violation]
  if (!Number.isInteger(fine)) return null
  const paid = (citation.payments ?? []).reduce((sum, item) => sum + item.amountCents, 0)
  if (citation.status === 'waived') return { fineCents: fine, lateFeeCents: 0, paidCents: paid, balanceCents: 0, late: false }
  const late = Date.parse(asOf) - Date.parse(citation.issuedAt) > rule.lateAfterDays * DAY
  const lateFeeCents = late ? Math.round(fine * rule.lateFeePct / 100) : 0
  return { fineCents: fine, lateFeeCents, paidCents: paid, balanceCents: Math.max(0, fine + lateFeeCents - paid), late }
}

export const recordFinePayment = (citation, { amountCents, at, by } = {}, rule = DEFAULT_FINE_RULE) => {
  const errors = []
  const owed = fineBalance(citation, at, rule)
  if (!owed) errors.push('This violation has no fine on the schedule.')
  else if (citation.status === 'waived') errors.push('A waived citation owes nothing.')
  else if (owed.balanceCents === 0) errors.push('Nothing is owed.')
  if (!Number.isInteger(amountCents) || amountCents <= 0) errors.push('Pay a whole number of cents above zero.')
  else if (owed && amountCents > owed.balanceCents) errors.push('A payment is not more than the balance.')
  if (!by) errors.push('Name who took the payment.')
  if (!Number.isFinite(Date.parse(at))) errors.push('A payment has a date.')
  if (errors.length) return { ok: false, errors }
  const payment = Object.freeze({ amountCents, at, by })
  const balanceCents = owed.balanceCents - amountCents
  const next = { ...citation, payments: Object.freeze([...(citation.payments ?? []), payment]), status: balanceCents === 0 ? 'paid' : citation.status }
  return { ok: true, citation: Object.freeze(next), balanceCents, posting: Object.freeze({ event: FINE_POSTING_EVENT, citationId: citation.id, amountCents, at }) }
}

export const createParkingPermitView = (dataset = defaultDataset(), { fineRule = DEFAULT_FINE_RULE } = {}) => {
  const base = createServiceFacade(PARKING_WORKSPACE_ID, dataset)
  const { parkingLots, parkingPermits } = base.tables
  const parkingRestrictions = base.tables.parkingRestrictions ?? []
  return Object.freeze({
    ...base,
    availability: (rule = DEFAULT_PARKING_RULE) => lotAvailability(parkingLots, rule),
    /** One student's permits, with the lot each is for. */
    permitsFor: (studentId) => parkingPermits.filter((item) => item.studentId === studentId).map((item) => {
      const lot = parkingLots.find((entry) => entry.id === item.lotId)
      return { id: item.id, status: item.status, lot: lot?.name || 'Unknown', permitType: lot?.permitType || null }
    }),
    /** Whether a permit opens a lot's gate now; the answer holds a reason and no person. */
    gateCheck: ({ permitId, studentId, lotId, at }) => {
      const mine = parkingPermits.filter((item) => (permitId ? item.id === permitId : item.studentId === studentId))
      const permit = mine.find((item) => item.status === 'active' && gateDecision({ permit: item, lotId, at }, { lots: parkingLots, restrictions: parkingRestrictions }).allowed) ?? mine[0]
      return gateDecision({ permit, lotId, at }, { lots: parkingLots, restrictions: parkingRestrictions })
    },
    /**
     * One student's citations with what is owed, from a `parkingCitations` table. Null until a college publishes one.
     * Amounts are whole cents; a citation whose violation is not on the schedule is left out.
     */
    finesFor: (studentId, asOf = base.asOf) => {
      const rows = base.tables.parkingCitations
      if (!Array.isArray(rows)) return null
      return rows.filter((row) => row.studentId === studentId).flatMap((row) => {
        const owed = fineBalance(row, asOf, fineRule)
        return owed ? [{ id: row.id, violation: row.violation, status: row.status, issuedAt: row.issuedAt, ...owed }] : []
      })
    },
    /** Counts only, by status. */
    permitSummary: () => {
      const byStatus = {}
      for (const item of parkingPermits) byStatus[item.status] = (byStatus[item.status] || 0) + 1
      return { total: parkingPermits.length, byStatus }
    },
  })
}

export const createParkingReadHandlers = (view = createParkingPermitView()) => Object.freeze({
  'highered.parking.permit': ({ subject }) => {
    const permits = view.permitsFor(subject)
    return permits.length ? { found: true, permits } : { found: false, message: 'No parking permit is on file for this person.' }
  },
  'highered.parking.availability': () => view.availability(),
  /** Whether the person's permit opens a lot's gate now. The answer is a reason code, never another holder. */
  'highered.parking.gate-check': ({ subject, query }) => {
    const lotId = typeof query?.lot === 'string' ? query.lot.slice(0, 40) : ''
    if (!lotId) return { found: false, message: 'Name the lot to check.' }
    const at = Number.isFinite(Date.parse(query?.at)) ? query.at : view.asOf
    return { found: true, lot: lotId, at, ...view.gateCheck({ studentId: subject, lotId, at }) }
  },
  /** A student reads the balance on their own citations. */
  'highered.parking.fine-balance': ({ subject }) => {
    const fines = view.finesFor(subject)
    if (!fines) return { found: false, message: 'Citations are not recorded in the data yet, so there is nothing to show.' }
    if (!fines.length) return { found: false, message: 'No citation is on file for this person.' }
    return { found: true, owedCents: fines.reduce((sum, item) => sum + item.balanceCents, 0), citations: fines.slice(0, 20) }
  },
})
