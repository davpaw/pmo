/**
 * Pure fixtures and rules for the policy studio: the policies in force, the
 * replay of a change on past cases, safeguard checks, and how many reviewers a
 * change needs. Deterministic and free of I/O. The vocabulary (guard policy,
 * two reviewers for a looser change) mirrors `packages/platform-server`.
 */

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
    library: { workspace: 'academic-records', module: 'registrar', category: 'enrollment', organization: 'provost-office', jurisdiction: 'us', duration: 'ongoing', reviewBy: '2027-08-15' },
    effectiveFrom: '2026-08-15',
    changes: [{ at: '2026-08-15', version: 3, from: 20, to: 18, by: 'author', reviewers: 1 }, { at: '2026-01-12', version: 2, from: 21, to: 20, by: 'author', reviewers: 1 }],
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
    library: { workspace: 'academic-records', module: 'registrar', category: 'transfer-credit', organization: 'registrar-office', jurisdiction: 'us', duration: 'ongoing', reviewBy: '2027-06-01' },
    effectiveFrom: '2026-06-01',
    changes: [{ at: '2026-06-01', version: 2, from: 15, to: 12, by: 'author', reviewers: 2 }, { at: '2025-09-01', version: 1, to: 15, by: 'author', reviewers: 1 }],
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
    library: { workspace: 'enrollment-management', module: 'admissions', category: 'enrollment', organization: 'enrollment-office', jurisdiction: 'us', duration: 'seasonal', reviewBy: '2027-09-01' },
    effectiveFrom: '2026-09-01',
    changes: [{ at: '2026-09-01', version: 1, to: 24, by: 'author', reviewers: 1 }],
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
      found, top,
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

/** How many past cases the policy flags at a value (the replay at today's value, before any draft). */
export const flaggedAt = (policy, value) => policy.cases.filter((entry) => entry > value).length

const WORD_RULES = Object.freeze([
  ['pol-transfer', /transfer|traslado|transferencia/i],
  ['pol-waitlist', /wait ?list|offer|hours?|lista de espera|oferta|horas?/i],
  ['pol-overload', /overload|credit|load|sobrecarga|cr[eé]dito|carga/i],
])

/**
 * Reads an author's sentence and finds the policy and the one number it names. It is deterministic and local: no model sees the
 * text. A sentence that names no policy or no whole number returns nothing; the author then uses the draft form instead.
 */
export const proposalFromWords = (text) => {
  const words = String(text ?? '').trim().slice(0, 300)
  const number = /(?<![\d.])(\d{1,3})(?![\d.])/.exec(words)
  const rule = WORD_RULES.find(([, pattern]) => pattern.test(words))
  if (!words || !number || !rule) return null
  return { policyId: rule[0], value: Number(number[1]), words }
}

/** A sample target for a review decision: this many days after the draft was sent. It is shown, never enforced. */
export const REVIEW_DUE_DAYS = 5
export const reviewDueAt = (sentIso) => {
  const sent = Date.parse(sentIso)
  return Number.isNaN(sent) ? '' : new Date(sent + REVIEW_DUE_DAYS * 86400000).toISOString()
}

/**
 * The past cases whose outcome changes between two limits, grouped by case value. Each case is a bare number from the synthetic
 * set (no names, no records). A policy flags a case above its limit, so a case between the limits is released or newly flagged.
 */
export const flippedCases = (policy, currentValue, newValue) => {
  const counts = new Map()
  for (const value of policy.cases) if ((value > currentValue) !== (value > newValue)) counts.set(value, (counts.get(value) || 0) + 1)
  return [...counts].sort((a, b) => a[0] - b[0]).map(([value, count]) => ({ value, count, outcome: value > newValue ? 'flagged' : 'released' }))
}

/**
 * Findings the assistant proposes by comparing the sample policies (8.20.16): two policies that set different credit limits, and a
 * policy that records no source. They are suggestions for a policy owner to decide, never a statement that a policy complies.
 * The ids are stable so a decision can be recorded against one.
 */
export const suggestedFindings = () => {
  const found = []
  const byUnit = POLICIES.filter((policy) => policy.param.unit === 'credits')
  for (const [index, first] of byUnit.entries()) {
    for (const second of byUnit.slice(index + 1)) {
      if (first.param.value !== second.param.value) found.push({ id: `conflict-${first.id}-${second.id}`, kind: 'conflict', severity: 'warning', policies: [first, second] })
    }
  }
  for (const policy of POLICIES) found.push({ id: `source-${policy.id}`, kind: 'source', severity: 'info', policies: [policy] })
  return found
}
/** A reason for an owner's decision on a finding is at least this long, as on the server. */
export const FINDING_REASON_MIN = 10
