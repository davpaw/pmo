/**
 * The governed metric catalog. A report is built only from these metrics and
 * the dimensions each one allows, so an AI designer can propose a definition
 * but cannot invent a number, read a person, or open a table the catalog does
 * not name. Every metric is an aggregate; none returns a name or an id.
 *
 * A metric says how to read rows from the dataset (`from`), how to total them
 * (`measure`), what it may be split by (`dimensions`), and whether the numbers
 * are observed or modeled. `from` returns plain rows keyed by dimension.
 */
export const CATALOG_VERSION = '2026-10-19.reports.v1'

/** A group smaller than this is hidden, never shown as a small number. */
export const MIN_CELL = 5

export const DIMENSIONS = Object.freeze({
  term: { label: 'Term', synonyms: ['term', 'semester'] },
  outcome: { label: 'Decision', synonyms: ['decision', 'outcome'] },
  hold_type: { label: 'Hold type', synonyms: ['hold type', 'type of hold'] },
  hold_owner: { label: 'Hold owner', synonyms: ['hold owner', 'office'] },
  building: { label: 'Building', synonyms: ['building', 'hall', 'residence hall'] },
  room_type: { label: 'Room type', synonyms: ['room type', 'type of room'] },
  plan: { label: 'Dining plan', synonyms: ['dining plan', 'meal plan', 'plan'] },
  lot: { label: 'Parking lot', synonyms: ['lot', 'garage', 'parking lot'] },
  permit_type: { label: 'Permit type', synonyms: ['permit type'] },
  severity: { label: 'Severity', synonyms: ['severity'] },
  status: { label: 'Status', synonyms: ['status'] },
  aid_year: { label: 'Aid year', synonyms: ['aid year'] },
  category: { label: 'Category', synonyms: ['category', 'kind'] },
  obligation: { label: 'Obligation', synonyms: ['obligation', 'training'] },
  regulation: { label: 'Regulation', synonyms: ['regulation', 'rule'] },
  exception_type: { label: 'Exception type', synonyms: ['exception type', 'type of exception'] },
})

const COUNT = Object.freeze({ agg: 'count' })
const SUM = Object.freeze({ agg: 'sum' })
const RATIO = Object.freeze({ agg: 'ratio' })

const metric = (id, label, config) => Object.freeze({
  id,
  label,
  unit: 'count',
  basis: 'observed',
  measure: COUNT,
  synonyms: Object.freeze([]),
  ...config,
  dimensions: Object.freeze(config.dimensions || []),
})

const nameOf = (rows, key = 'id') => new Map(rows.map((row) => [row[key], row.name]))

export const REPORT_METRICS = Object.freeze([
  metric('enrollment.headcount', 'Headcount', {
    measure: SUM, dimensions: ['term'], basis: 'mixed', domain: 'enrollment',
    synonyms: ['headcount', 'students enrolled', 'enrollment size', 'how many students'],
    from: (t) => t.termSummaries.map((row) => ({ term: row.term, value: row.headcount, basis: String(row.basis).startsWith('modeled') ? 'modeled' : 'observed' })),
  }),
  metric('registration.enrolled_seats', 'Enrolled seats', {
    dimensions: ['term'], domain: 'registration', synonyms: ['enrolled seats', 'registrations', 'registered', 'seats taken'],
    from: (t) => t.enrollments.filter((row) => row.status === 'enrolled').map((row) => ({ term: row.term })),
  }),
  metric('registration.waitlisted_seats', 'Waitlisted seats', {
    dimensions: ['term'], domain: 'registration', synonyms: ['waitlisted', 'waitlist'],
    from: (t) => t.enrollments.filter((row) => row.status === 'waitlisted').map((row) => ({ term: row.term })),
  }),
  metric('registration.section_fill_rate', 'Section fill rate', {
    unit: 'percent', measure: RATIO, dimensions: ['term'], domain: 'registration', synonyms: ['fill rate', 'section fill', 'seat fill', 'section capacity'],
    from: (t) => t.sections.map((row) => ({ term: row.term, num: row.enrolled, den: row.capacity })),
  }),
  metric('registration.open_holds', 'Open registration holds', {
    dimensions: ['hold_type', 'hold_owner'], domain: 'registration', synonyms: ['holds', 'registration holds', 'open holds'],
    from: (t) => t.holds.filter((row) => row.type !== 'immunization').map((row) => ({ hold_type: row.type, hold_owner: row.owner })),
  }),
  metric('admissions.applications', 'Applications', {
    dimensions: ['term'], domain: 'admissions', synonyms: ['applications', 'applicants', 'applied'],
    from: (t) => t.applications.map((row) => ({ term: row.term })),
  }),
  metric('admissions.decisions', 'Admission decisions', {
    dimensions: ['outcome'], domain: 'admissions', synonyms: ['admission decisions', 'admits', 'admit rate', 'decisions'],
    from: (t) => t.decisions.map((row) => ({ outcome: row.outcome })),
  }),
  metric('housing.open_beds', 'Open beds', {
    measure: SUM, dimensions: ['building', 'room_type'], domain: 'dorms', synonyms: ['open beds', 'available beds', 'open rooms', 'available rooms', 'vacancies'],
    from: (t) => {
      const buildings = nameOf(t.housingBuildings)
      return t.housingRooms.map((row) => ({ building: buildings.get(row.buildingId), room_type: row.type, value: row.beds - row.occupied }))
    },
  }),
  metric('housing.occupancy', 'Housing occupancy', {
    unit: 'percent', measure: RATIO, dimensions: ['building', 'room_type'], domain: 'dorms', synonyms: ['housing occupancy', 'dorm occupancy', 'residence occupancy', 'occupancy of the halls', 'occupancy'],
    from: (t) => {
      const buildings = nameOf(t.housingBuildings)
      return t.housingRooms.map((row) => ({ building: buildings.get(row.buildingId), room_type: row.type, num: row.occupied, den: row.beds }))
    },
  }),
  metric('dining.accounts', 'Dining accounts', {
    dimensions: ['plan'], domain: 'food-plans', synonyms: ['dining accounts', 'meal plans', 'meal plan accounts', 'dining plans'],
    from: (t) => {
      const plans = nameOf(t.diningPlans)
      return t.diningAccounts.map((row) => ({ plan: plans.get(row.planId) }))
    },
  }),
  metric('parking.occupancy', 'Parking occupancy', {
    unit: 'percent', measure: RATIO, dimensions: ['lot', 'permit_type'], domain: 'parking', synonyms: ['parking occupancy', 'lot occupancy', 'garage occupancy', 'parking lots', 'parking', 'garage', 'lot'],
    from: (t) => t.parkingLots.map((row) => ({ lot: row.name, permit_type: row.permitType, num: (row.capacity * row.occupancyPct) / 100, den: row.capacity })),
  }),
  metric('safety.open_incidents', 'Open safety incidents', {
    dimensions: ['severity', 'status'], domain: 'safety', synonyms: ['open incidents', 'safety incidents', 'incidents'],
    from: (t) => t.incidents.filter((row) => row.status !== 'closed').map((row) => ({ severity: row.severity, status: row.status })),
  }),
  metric('safety.overdue_followups', 'Overdue safety follow-ups', {
    dimensions: ['severity'], domain: 'safety', synonyms: ['overdue follow-ups', 'overdue followups', 'follow-ups overdue', 'follow ups'],
    from: (t) => t.incidents.filter((row) => row.status === 'follow-up-due').map((row) => ({ severity: row.severity })),
  }),
  metric('aid.verifications_pending', 'Aid verifications pending', {
    dimensions: ['aid_year'], domain: 'student-aid', synonyms: ['verifications', 'aid verifications', 'verification backlog'],
    from: (t) => t.aidVerifications.filter((row) => row.status === 'pending').map((row) => ({ aid_year: row.aidYear })),
  }),
  metric('aid.sap_reviews', 'Aid satisfactory-progress reviews', {
    dimensions: ['status'], domain: 'aid-eligibility', synonyms: ['sap reviews', 'satisfactory academic progress', 'sap', 'satisfactory progress'],
    from: (t) => t.sapReviews.map((row) => ({ status: row.status })),
  }),
  metric('finance.active_payment_plans', 'Active payment plans', {
    domain: 'finances', synonyms: ['payment plans', 'active payment plans'],
    from: (t) => t.paymentPlans.filter((row) => row.paid < row.installments).map(() => ({})),
  }),
  metric('support.open_cases', 'Open support cases', {
    dimensions: ['category', 'status'], domain: 'support', synonyms: ['support cases', 'open cases', 'caseload'],
    from: (t) => t.supportCases.filter((row) => row.status !== 'closed').map((row) => ({ category: row.category, status: row.status })),
  }),
  metric('compliance.attestation_rate', 'Attestation completion', {
    unit: 'percent', measure: RATIO, dimensions: ['obligation', 'regulation'], domain: 'compliance', synonyms: ['attestation completion', 'training completion', 'compliance completion', 'attestations'],
    from: (t) => {
      const obligations = new Map(t.obligations.map((row) => [row.id, row]))
      return t.attestations.map((row) => ({ obligation: obligations.get(row.obligationId)?.name, regulation: obligations.get(row.obligationId)?.regulation, num: row.status === 'complete' ? 1 : 0, den: 1 }))
    },
  }),
  metric('compliance.overdue_attestations', 'Overdue attestations', {
    dimensions: ['obligation', 'regulation'], domain: 'compliance', synonyms: ['overdue attestations', 'overdue training', 'overdue compliance'],
    from: (t) => {
      const obligations = new Map(t.obligations.map((row) => [row.id, row]))
      return t.attestations.filter((row) => row.status === 'overdue').map((row) => ({ obligation: obligations.get(row.obligationId)?.name, regulation: obligations.get(row.obligationId)?.regulation }))
    },
  }),
  metric('operations.open_exceptions', 'Open operational exceptions', {
    dimensions: ['exception_type', 'status'], domain: 'operations', synonyms: ['operational exceptions', 'open exceptions', 'exceptions'],
    from: (t) => t.operationalExceptions.map((row) => ({ exception_type: row.type, status: row.status })),
  }),
  metric('campus_life.events', 'Campus events', {
    dimensions: ['status'], domain: 'campus-life', synonyms: ['campus events', 'events'],
    from: (t) => t.events.map((row) => ({ status: row.status })),
  }),
])

/** What a report can never contain, and why. The designer refuses these and says so. */
export const EXCLUDED_TOPICS = Object.freeze([
  { id: 'person-level', reason: 'A report shows counts and rates. It never lists a student, applicant or employee, or shows a name or an id.', pattern: /\b(names?|list of (students|applicants|staff|employees)|each (student|applicant|employee)|per (student|applicant)|individual|ssn|social security|email addresses?)\b/ },
  { id: 'health', reason: 'Health and clinical data is restricted to health staff and is not in the metric catalog.', pattern: /\b(health|medical|clinical|diagnos\w*|immuni[sz]ation|counsel(l)?ing|disabilit\w*)\b/ },
  { id: 'grades', reason: 'Individual grades and transcripts are student records, not metrics.', pattern: /\b(grades?|gpa|transcripts?)\b/ },
])

export const REPORT_CATALOG = Object.freeze({
  version: CATALOG_VERSION,
  minCell: MIN_CELL,
  dimensions: DIMENSIONS,
  metrics: REPORT_METRICS,
  excluded: EXCLUDED_TOPICS,
})

export const getMetric = (id, catalog = REPORT_CATALOG) => catalog.metrics.find((item) => item.id === id) || null

/** The part of the catalog a designer may be shown: names, units and splits, never rows or code. */
export const catalogForDesigner = (catalog = REPORT_CATALOG) => ({
  version: catalog.version,
  minCell: catalog.minCell,
  metrics: catalog.metrics.map((item) => ({
    id: item.id, label: item.label, unit: item.unit, basis: item.basis,
    dimensions: [...item.dimensions], synonyms: [...item.synonyms],
  })),
  dimensions: Object.entries(catalog.dimensions).map(([id, item]) => ({ id, label: item.label })),
  excluded: catalog.excluded.map((item) => ({ id: item.id, reason: item.reason })),
})
