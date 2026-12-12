/** Fixture data and the model for the enrollment forecast. A simple, explainable model, not a prediction service. */
import { APPROVER_FOR } from '@highered/ui-requests'

export const FORECAST_BASE = Object.freeze({ admits: 3200, yieldPct: 31, seats: 1000, tuition: 14200, aidPct: 38, seatsPerSection: 60 })
/** Where the figures on the screen come from. The local screen shows sample figures; the connected view takes the same fields from the server. */
export const FORECAST_BASIS = Object.freeze({ modeled: Object.freeze({ basis: 'modeled', asOf: '2026-10-18' }), observed: Object.freeze({ basis: 'observed', asOf: '2026-10-18' }), sample: true })
export const OUTREACH_LEVELS = Object.freeze(['None', 'Standard', 'Enhanced', 'Maximum'])
export const SCENARIO_LIMITS = Object.freeze({ aidPct: { min: 30, max: 50 }, outreach: { min: 0, max: 3 }, sections: { min: 0, max: 6 } })
export const DEFAULT_SCENARIO = Object.freeze({ aidPct: 38, outreach: 1, sections: 0 })

const clamp = (value, { min, max }, fallback) => {
  const number = Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

export const normaliseScenario = (input = {}) => ({
  aidPct: clamp(Number(input.aidPct ?? DEFAULT_SCENARIO.aidPct), SCENARIO_LIMITS.aidPct, DEFAULT_SCENARIO.aidPct),
  outreach: clamp(Number(input.outreach ?? DEFAULT_SCENARIO.outreach), SCENARIO_LIMITS.outreach, DEFAULT_SCENARIO.outreach),
  sections: clamp(Number(input.sections ?? DEFAULT_SCENARIO.sections), SCENARIO_LIMITS.sections, DEFAULT_SCENARIO.sections),
})

/** A simple, explainable model: aid and outreach lift yield, seats cap the result. */
export const forecast = (input = DEFAULT_SCENARIO) => {
  const scenario = normaliseScenario(input)
  const yieldPct = FORECAST_BASE.yieldPct + 0.45 * (scenario.aidPct - FORECAST_BASE.aidPct) + 0.9 * (scenario.outreach - 1)
  const demand = Math.round(FORECAST_BASE.admits * (yieldPct / 100))
  const seats = FORECAST_BASE.seats + scenario.sections * FORECAST_BASE.seatsPerSection
  const spread = 0.07
  const expected = Math.min(demand, seats)
  const low = Math.min(Math.round(demand * (1 - spread)), seats)
  const high = Math.min(Math.round(demand * (1 + spread)), seats)
  const netPerStudent = FORECAST_BASE.tuition * (1 - (scenario.aidPct / 100) * 0.6)
  const unmet = Math.max(0, demand - seats)
  const notes = []
  if (unmet > 0) notes.push(`Demand is ${unmet} above the seats available. About ${Math.ceil(unmet / FORECAST_BASE.seatsPerSection)} more sections would close the gap.`)
  if (expected / seats < 0.9) notes.push(`Seats would be ${Math.round((expected / seats) * 100)}% full. Consider fewer sections or more outreach.`)
  return {
    scenario, yieldPct: Math.round(yieldPct * 10) / 10, demand, seats, expected, low, high, unmet, sectionsNeeded: Math.ceil(unmet / FORECAST_BASE.seatsPerSection),
    netPerStudent: Math.round(netPerStudent),
    // How far the aid and outreach settings moved the yield from the base, in points; the model is linear, so the two add up.
    aidPoints: Math.round(0.45 * (scenario.aidPct - FORECAST_BASE.aidPct) * 10) / 10, outreachPoints: Math.round(0.9 * (scenario.outreach - 1) * 10) / 10,
    utilizationPct: Math.round((expected / seats) * 100),
    netRevenueM: Math.round((expected * netPerStudent) / 1e5) / 10,
    notes,
  }
}

export const FUNNEL = Object.freeze([
  { stage: 'Inquiries', value: 21400, prior: 20100 },
  { stage: 'Applied', value: 6900, prior: 6450 },
  { stage: 'Admitted', value: 3200, prior: 3050 },
  { stage: 'Deposited', value: 1040, prior: 940 },
])

export const SEGMENTS = Object.freeze([
  { id: 'seg-aid', name: 'First-generation admits', size: 212, risk: '18% likely to not enroll', cause: 'Aid gap above $2,000' },
  { id: 'seg-seat', name: 'Biology admits', size: 340, risk: 'Core sections nearly full', cause: 'BIO 101 has 14 seats left' },
  { id: 'seg-late', name: 'Late deposit group', size: 96, risk: '24% likely to not enroll', cause: 'Deposit deadline in 6 days' },
])

export const INTERVENTIONS = Object.freeze([
  { id: 'int-bio', title: 'Open 2 sections of BIO 101', effect: '+120 seats, about +34 enrolled', revenue: '+$0.4M net tuition', seats: '+120 seats', segment: 'seg-seat' },
  { id: 'int-math', title: 'Open 1 section of MATH 110', effect: '+60 seats, about +12 enrolled', revenue: '+$0.1M net tuition', seats: '+60 seats', segment: 'seg-seat' },
  { id: 'int-deposit', title: 'Extend the deposit deadline by one week', effect: 'About +14 enrolled from the late group', revenue: '+$0.15M net tuition', seats: 'No change', segment: 'seg-late' },
])

export const buildIntervention = (intervention, { at, id }) => ({
  id, kind: 'capacity', title: intervention.title, subjectName: 'Institution', subjectIsYou: false, interventionId: intervention.id,
  requestedAt: at, due: '3d', status: 'pending', approverRole: APPROVER_FOR.capacity, scopes: [],
  plan: [intervention.title, `Expected effect: ${intervention.effect}`],
  rationale: ['Raised from the enrollment forecast by the Provost', `Segment: ${SEGMENTS.find((s) => s.id === intervention.segment)?.name || 'all admits'}`],
  citations: ['Enrollment forecast, current scenario', 'Catalog §4.1 Section capacity'],
  impact: { graduation: 'No change', aid: 'No change', tuition: intervention.revenue, seats: intervention.seats },
  trace: [
    { rule: 'Changing section capacity needs registrar approval', outcome: 'needs-review' },
    { rule: 'No student records were used to make this recommendation', outcome: 'pass' },
    { rule: 'Requester cannot approve their own request', outcome: 'pass' },
  ],
  decision: null, closedReason: null,
  timeline: [{ at, label: 'Raised from the enrollment forecast' }, { at, label: 'Policy: registrar approval required' }],
})
