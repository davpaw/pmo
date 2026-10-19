import { createServiceFacade, defaultDataset } from '@highered/synthetic-data'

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

export const createParkingPermitView = (dataset = defaultDataset()) => {
  const base = createServiceFacade(PARKING_WORKSPACE_ID, dataset)
  const { parkingLots, parkingPermits } = base.tables
  return Object.freeze({
    ...base,
    availability: (rule = DEFAULT_PARKING_RULE) => lotAvailability(parkingLots, rule),
    /** One student's permits, with the lot each is for. */
    permitsFor: (studentId) => parkingPermits.filter((item) => item.studentId === studentId).map((item) => {
      const lot = parkingLots.find((entry) => entry.id === item.lotId)
      return { id: item.id, status: item.status, lot: lot?.name || 'Unknown', permitType: lot?.permitType || null }
    }),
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
})
