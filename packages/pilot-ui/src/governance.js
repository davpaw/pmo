/**
 * Pure fixtures and rules for the governance and executive surfaces: the audit
 * ledger, the policy studio, operations health and the enrollment forecast.
 *
 * Everything here is deterministic and has no I/O, so the store and the tests
 * share one source of truth. The vocabulary (guard policy, two reviewers for a
 * looser change, a write-blocking degraded mode, restricted health records)
 * mirrors `packages/platform-server`.
 */

/* ---------- Audit ledger: an append-only, hash-chained list ---------- */

/**
 * 53-bit string hash (cyrb53). A stand-in for the server's SHA-256: it shows
 * the chain behaviour in the prototype and is not a security control.
 */
export const hashString = (text, seed = 0) => {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

export const GENESIS_HASH = '0'.repeat(14)

const canonical = (entry) => JSON.stringify([
  entry.seq, entry.prevHash, entry.at, entry.actor, entry.action, entry.subject, entry.summary, Boolean(entry.restricted),
])

export const appendEntry = (ledger, body) => {
  const prev = ledger[ledger.length - 1]
  const entry = {
    seq: prev ? prev.seq + 1 : 1,
    prevHash: prev ? prev.hash : GENESIS_HASH,
    at: body.at,
    actor: body.actor,
    action: body.action,
    subject: body.subject,
    summary: body.summary,
    restricted: Boolean(body.restricted),
  }
  return [...ledger, { ...entry, hash: hashString(canonical(entry)) }]
}

/** Recomputes the whole chain. Reports the first entry that does not match. */
export const verifyLedger = (ledger) => {
  let expectedPrev = GENESIS_HASH
  for (const entry of ledger) {
    if (entry.prevHash !== expectedPrev || entry.hash !== hashString(canonical(entry))) {
      return { ok: false, brokenAt: entry.seq, length: ledger.length, head: null }
    }
    expectedPrev = entry.hash
  }
  return { ok: true, brokenAt: null, length: ledger.length, head: expectedPrev }
}

/** Alters one entry without resealing it, as a tampering attempt would. */
export const tamperLedger = (ledger, index = Math.floor(ledger.length / 2)) => {
  const target = Math.min(Math.max(index, 0), ledger.length - 1)
  return ledger.map((entry, i) => (i === target ? { ...entry, summary: `${entry.summary} (edited)` } : entry))
}

export const LEDGER_FILTERS = Object.freeze(['all', 'proposal', 'policy', 'consent', 'access', 'platform'])

const SEED_EVENTS = Object.freeze([
  { ago: 9800, actor: 'Registrar office', action: 'access.granted', subject: 'enrollment-record', summary: 'Enrollment verification for spring term' },
  { ago: 4300, actor: 'Financial aid office', action: 'access.granted', subject: 'aid-summary', summary: 'Annual aid review' },
  { ago: 3100, actor: 'Priya Raman (Policy author)', action: 'policy.published', subject: 'pol-waitlist', summary: 'Waitlist offer window set to 24 hours (version 1)' },
  { ago: 1500, actor: 'Sam Patel', action: 'proposal.created', subject: 'prop-seed-2', summary: 'Program change: Psychology to Neuroscience' },
  { ago: 400, actor: 'Registrar office', action: 'access.denied', subject: 'student-health', summary: 'Restricted workspace. Payload withheld.', restricted: true },
  { ago: 95, actor: 'Jordan Lee', action: 'proposal.created', subject: 'prop-seed-1', summary: 'Credit overload: 19 credits' },
])

export const seedLedger = (clock = () => new Date()) => SEED_EVENTS.reduce((ledger, event) => appendEntry(ledger, {
  at: new Date(clock().getTime() - event.ago * 60_000).toISOString(),
  actor: event.actor, action: event.action, subject: event.subject, summary: event.summary, restricted: event.restricted,
}), [])

export const filterLedger = (ledger, filter) => (filter === 'all' ? ledger : ledger.filter((entry) => entry.action.startsWith(`${filter}.`)))

/* ---------- Policy studio ---------- */

/** A repeatable pseudo-random list, so a replay never changes between renders. */
const history = (seed, count, min, max) => {
  let state = seed
  return Array.from({ length: count }, () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    return min + (state >>> 8) % (max - min + 1)
  })
}

/**
 * Every policy flags a past case when `value > param`. Raising the number lets
 * more cases through, so it is a looser change; lowering it is stricter.
 *
 * `authority` and `objective` say where a rule gets its force and what it
 * protects. `guardrail` is a hard limit no draft may cross: `mustFlagAbove`
 * means every value above it is always flagged, `mustNotFlagAtOrBelow` means
 * every value at or below it never is. `dependents` lists what has to be
 * re-checked when the rule changes; `openCases` are unfinished cases.
 */
export const POLICIES = Object.freeze([
  {
    id: 'pol-overload', name: 'Credit overload review', guard: false, version: 3,
    summary: 'A load above the limit needs advisor approval.',
    authority: 'institution', objective: 'Protect students from loads they are unlikely to finish.',
    guardrail: { title: 'A load above 21 credits is always held for review', mustFlagAbove: 21 },
    dependents: {
      workUnits: ['Credit overload request'], roles: ['Advisor'], policies: [],
      artifacts: [{ type: 'Notice', title: 'Held-for-review message to the student' }, { type: 'Queue', title: 'Advisor review queue' }],
    },
    openCases: [19],
    param: { label: 'Credit limit before review', unit: 'credits', value: 18, min: 15, max: 24 },
    flagged: 'requests held for review', cases: history(7, 60, 12, 22), caseNoun: 'past load requests',
  },
  {
    id: 'pol-transfer', name: 'Transfer credit review', guard: true, version: 2,
    summary: 'Transfers above the limit need review. Guard policy: every change needs two reviewers.',
    authority: 'institution', objective: 'Keep degree credit from entering the record unreviewed.',
    guardrail: null,
    dependents: {
      workUnits: ['Transfer credit evaluation'], roles: ['Registrar'], policies: ['Credit overload review'],
      artifacts: [{ type: 'Report', title: 'Transfer articulation report' }],
    },
    openCases: [14, 31],
    param: { label: 'Credits accepted without review', unit: 'credits', value: 12, min: 6, max: 30 },
    flagged: 'transfers held for review', cases: history(11, 48, 3, 33), caseNoun: 'past transfer requests',
  },
  {
    id: 'pol-waitlist', name: 'Waitlist offer window', guard: false, version: 1,
    summary: 'An offer lapses if the student does not answer in time.',
    authority: 'unit', objective: 'Give students enough time to answer before a seat is released.',
    guardrail: { title: 'No offer lapses within 12 hours', mustNotFlagAtOrBelow: 12 },
    dependents: {
      workUnits: ['Waitlist offer'], roles: ['Registrar'], policies: [],
      artifacts: [{ type: 'Notice', title: 'Offer reminder message' }],
    },
    openCases: [30, 8],
    param: { label: 'Hours to answer an offer', unit: 'hours', value: 24, min: 6, max: 72 },
    flagged: 'offers that lapse', cases: history(23, 80, 2, 70), caseNoun: 'past waitlist offers',
  },
])

export const policyById = (id) => POLICIES.find((policy) => policy.id === id)

export const isValidValue = (policy, value) => Number.isInteger(value) && value >= policy.param.min && value <= policy.param.max

/** Replays past cases against the proposed value. Counts only: no names, no records. */
export const simulatePolicy = (policy, currentValue, newValue) => {
  const total = policy.cases.length
  const before = policy.cases.filter((value) => value > currentValue).length
  const after = policy.cases.filter((value) => value > newValue).length
  const direction = newValue > currentValue ? 'looser' : newValue < currentValue ? 'stricter' : 'same'
  return { total, before, after, changed: Math.abs(after - before), direction, currentValue, newValue }
}

/** Two reviewers for a guard policy, a statute-level rule, or any change that lets more cases through. */
export const reviewersRequired = (policy, simulation) => (policy.guard || policy.authority === 'statute' || simulation.direction === 'looser' ? 2 : 1)

export const reviewerReason = (policy, simulation) => {
  if (policy.guard) return 'This is a guard policy.'
  if (policy.authority === 'statute') return 'This rule comes from law or regulation.'
  if (simulation.direction === 'looser') return 'The change lets more cases through.'
  return 'A stricter change needs one reviewer.'
}

export const AUTHORITY_LABEL = Object.freeze({
  statute: 'Law or regulation', institution: 'Institution policy', unit: 'Unit policy', practice: 'Custom',
})

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`

/**
 * Safeguard checks and a list of what depends on the rule, shown to reviewers
 * before they decide. Mirrors the platform server's invariant suite and
 * requalification report. The guardrail is checked over every whole value in
 * range, not only past cases; counts only, never names.
 */
export const assessPolicyChange = (policy, currentValue, newValue) => {
  const flaggedAt = (limit, value) => value > limit
  const top = policy.param.max + 10
  const breaks = (limit) => {
    const rule = policy.guardrail
    let count = 0
    for (let value = 0; value <= top; value += 1) {
      if (rule.mustFlagAbove !== undefined && value > rule.mustFlagAbove && !flaggedAt(limit, value)) count += 1
      if (rule.mustNotFlagAtOrBelow !== undefined && value <= rule.mustNotFlagAtOrBelow && flaggedAt(limit, value)) count += 1
    }
    return count
  }

  const results = [
    { id: 'human-in-the-loop', title: 'Changing work never runs without a person approving it', status: 'unaffected', detail: 'The change moves a review threshold. Approval is still required.' },
    { id: 'no-self-approval', title: 'The person a request is about cannot approve it', status: 'unaffected', detail: 'No approver rule is touched.' },
    { id: 'consent-holds', title: 'A consent requirement is never dropped', status: 'unaffected', detail: 'No consent rule is touched.' },
  ]
  if (policy.guardrail) {
    const found = breaks(newValue)
    const already = breaks(currentValue)
    results.push({
      id: 'guardrail', title: policy.guardrail.title,
      status: found === 0 ? 'pass' : already > 0 ? 'preexisting' : 'fail',
      detail: found === 0 ? `Holds for every whole value from 0 to ${top}.` : `Broken for ${plural(found, 'value', 'values')} in the range 0 to ${top}.`,
    })
  }
  const blocking = results.some((result) => result.status === 'fail')

  const { dependents, openCases = [] } = policy
  const reopen = openCases.filter((value) => flaggedAt(currentValue, value) !== flaggedAt(newValue, value)).length
  const steps = []
  if (reopen) steps.push(`Re-check ${plural(reopen, 'open case', 'open cases')} whose outcome would change.`)
  if (dependents.policies.length) steps.push(`Review ${plural(dependents.policies.length, 'related policy', 'related policies')}: ${dependents.policies.join(', ')}.`)
  if (dependents.artifacts.length) steps.push(`Requalify ${plural(dependents.artifacts.length, 'dependent item', 'dependent items')}.`)

  return {
    blocking,
    states: policy.guardrail ? top + 1 : 0,
    results,
    requalification: { ...dependents, reopen, openTotal: openCases.length, steps },
  }
}

/* ---------- Retention ---------- */

export const RETENTION = Object.freeze([
  { id: 'ret-ledger', dataset: 'Audit ledger', keep: '7 years', records: 1840, expiring: 0, note: 'Append-only. Entries are never edited or removed early.' },
  { id: 'ret-access', dataset: 'Access log', keep: '6 years', records: 5210, expiring: 0, note: 'Students can see their own entries.' },
  { id: 'ret-ai', dataset: 'AI request records', keep: '90 days', records: 12480, expiring: 931, note: 'Only the fields sent and withheld are kept.' },
  { id: 'ret-consent', dataset: 'Consent history', keep: 'Life of the record plus 6 years', records: 3120, expiring: 0, note: 'Needed to prove what was allowed at the time.' },
  { id: 'ret-health', dataset: 'Health records', keep: 'Set by the restricted workspace', records: null, expiring: null, restricted: true, note: 'Not visible to this role.' },
])

/* ---------- Operations ---------- */

export const SERVICES = Object.freeze([
  { id: 'policy-engine', name: 'Policy engine', latencyMs: 12 },
  { id: 'proposals', name: 'Proposal store', latencyMs: 18 },
  { id: 'consent', name: 'Consent store', latencyMs: 9 },
  { id: 'ledger', name: 'Audit ledger', latencyMs: 21 },
  { id: 'events', name: 'Event backbone', latencyMs: 34 },
  { id: 'agents', name: 'Agent registry', latencyMs: 15 },
])

export const serviceHealth = (mode) => SERVICES.map((service) => {
  if (mode === 'degraded' && service.id === 'ledger') return { ...service, status: 'failed', note: 'Chain verification failed.' }
  if (mode === 'degraded' && ['proposals', 'policy-engine'].includes(service.id)) return { ...service, status: 'read-only', note: 'Writes are blocked until the ledger is recovered.' }
  return { ...service, status: 'up', note: '' }
})

export const PLATFORM_FACTS = Object.freeze({
  registry: { actions: 120, proposeOnly: 70, notConnected: 50 },
  rateLimit: { perActorPerMinute: 60, writesPerMinute: 20, throttled24h: 3 },
  events: { published24h: 1284, backlog: 0 },
})

/* ---------- Executive forecast ---------- */

export const FORECAST_BASE = Object.freeze({ admits: 3200, yieldPct: 31, seats: 1000, tuition: 14200, aidPct: 38, seatsPerSection: 60 })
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
    scenario, yieldPct: Math.round(yieldPct * 10) / 10, demand, seats, expected, low, high, unmet,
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
  requestedAt: at, due: '3d', status: 'pending', approverRole: 'registrar', scopes: [],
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
