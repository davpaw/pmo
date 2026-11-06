import { createPolicy, validatePolicy } from './policy.js'

/**
 * Versioned institutional policy data. Numeric gates and read-side exception
 * flags are evaluated by the shared decision point against trusted server facts.
 * A flag never authorizes a write; proposal approval remains a human decision.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const MONEY_POLICIES = Object.freeze([
  policy({
    id: 'finances.payment-plan-accounts',
    title: 'Student accounts approves payment plans',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'student-accounts',
    appliesTo: { workUnitIds: ['highered.finances.payment-plan'] },
    objective: 'A payment plan defers money the institution is owed, so the office that collects it decides.',
    explanation: 'Setting up or changing a payment plan needs student accounts.',
    dependsOn: [{ type: 'module', id: 'finances' }, { type: 'role', id: 'student-accounts' }],
  }),
  policy({
    id: 'student-aid.aid-appeal-reviewer',
    title: 'A financial-aid reviewer decides aid appeals',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.student-aid.aid-appeal'] },
    objective: 'An appeal or a change in circumstances can change an award, so a person who knows aid rules decides.',
    explanation: 'An aid appeal needs a financial-aid reviewer, with the circumstances the student reported.',
    dependsOn: [{ type: 'module', id: 'student-aid' }, { type: 'role', id: 'financial_aid_reviewer' }],
  }),
  policy({
    id: 'aid-eligibility.exception-review-reviewer',
    title: 'A financial-aid reviewer decides eligibility exceptions',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.aid-eligibility.exception-review'] },
    objective: 'A SAP appeal or eligibility review is a judgment about one student and is never decided by a rule alone.',
    explanation: 'An eligibility exception needs a financial-aid reviewer.',
    dependsOn: [{ type: 'module', id: 'aid-eligibility' }, { type: 'role', id: 'financial_aid_reviewer' }],
  }),
  policy({
    id: 'aid-eligibility.rule-simulation-director',
    title: 'The financial aid director approves eligibility rule changes',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'aid-director',
    appliesTo: { workUnitIds: ['highered.aid-eligibility.rule-simulation'] },
    objective: 'A new threshold changes who keeps aid, so it takes effect only after the director has seen how many students it moves.',
    explanation: 'A new or changed eligibility rule needs the financial aid director, with the modeled effect.',
    dependsOn: [{ type: 'module', id: 'aid-eligibility' }, { type: 'role', id: 'aid-director' }],
  }),
  policy({
  "id": "finances.payment-plan-terms",
  "title": "Payment plans require at least 500 dollars and two to four whole installments",
  "kind": "eligibility",
  "effect": "deny",
  "appliesTo": {
    "workUnitIds": [
      "highered.finances.payment-plan"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.account.balanceCents"
      },
      "operator": "gte",
      "value": 50000
    },
    {
      "source": {
        "path": "server.account.installmentsValid"
      },
      "operator": "equals",
      "value": true
    },
    {
      "source": {
        "path": "action.installments"
      },
      "operator": "gte",
      "value": 2
    },
    {
      "source": {
        "path": "action.installments"
      },
      "operator": "lte",
      "value": 4
    }
  ],
  "explanation": "Payment plans require at least 500 dollars and two to four whole installments.",
  "objective": "Payment plans require at least 500 dollars and two to four whole installments.",
  "appliesWhen": "conditions_unmet"
}),
  policy({
  "id": "aid-eligibility.impact-gate",
  "title": "An eligibility change may newly put at most five percent of students at risk",
  "kind": "eligibility",
  "effect": "deny",
  "appliesTo": {
    "workUnitIds": [
      "highered.aid-eligibility.rule-simulation"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.eligibility.newlyAtRiskPct"
      },
      "operator": "lte",
      "value": 5
    }
  ],
  "explanation": "An eligibility change may newly put at most five percent of students at risk.",
  "objective": "An eligibility change may newly put at most five percent of students at risk.",
  "appliesWhen": "conditions_unmet"
}),

])

/**
 * The demo stand-in these policies replace. Keeping both would name the same
 * approver twice, so the platform seeds the demo set without it.
 */
export const MONEY_SUPERSEDED_DEMO_POLICY_IDS = Object.freeze(['demo.aid-review'])

export const MONEY_POLICY_IDS = Object.freeze(MONEY_POLICIES.map((item) => item.id))

export const validateMoneyPolicies = (policies = MONEY_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}

/** GPA and pace are policy data, shared by the SAP service and platform seeding. */
export const DEFAULT_SAP_THRESHOLDS = Object.freeze({ minGpa: 2.0, minPace: 67 })

/**
 * What an institution may set beyond GPA and pace, and how far. A value outside these limits is refused, so a
 * policy file cannot turn a measure off by setting it to something unreachable.
 */
export const SAP_TERM_LIMITS = Object.freeze({
  maxAttemptedCredits: Object.freeze({ min: 1, max: 1000 }),
  requirements: Object.freeze({ max: 12 }),
  renewalTerms: Object.freeze({ max: 20 }),
})
const SAP_OPERATORS = Object.freeze(['gte', 'lte', 'equals'])
const SAP_SOURCE_KINDS = Object.freeze(['counter', 'tier', 'progress'])
const RESERVED_REQUIREMENT_IDS = Object.freeze(['gpa', 'pace', 'timeframe'])
const UNSAFE_KEYS = Object.freeze(['__proto__', 'constructor', 'prototype'])
const NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const inRange = (value, { min, max }) => Number.isFinite(value) && value >= min && value <= max

const resolveRequirement = (item) => {
  if (!plain(item) || Object.keys(item).some((key) => !['id', 'label', 'source', 'operator', 'value'].includes(key))) throw new TypeError('A SAP requirement must contain only id, label, source, operator and value.')
  if (typeof item.id !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(item.id) || RESERVED_REQUIREMENT_IDS.includes(item.id)) throw new TypeError('A SAP requirement needs its own short id (lower case letters, digits and hyphens).')
  if (item.label !== undefined && (typeof item.label !== 'string' || !item.label.trim() || item.label.length > 80)) throw new TypeError('A SAP requirement label must be from 1 to 80 characters.')
  if (!SAP_OPERATORS.includes(item.operator)) throw new TypeError('A SAP requirement operator must be gte, lte or equals.')
  if (!Number.isFinite(item.value)) throw new TypeError('A SAP requirement value must be a number.')
  const source = item.source
  if (!plain(source) || !SAP_SOURCE_KINDS.includes(source.kind) || typeof source.metric !== 'string' || !NAME.test(source.metric)) throw new TypeError('A SAP requirement source must name a counter, tier or progress measure.')
  const named = source.kind === 'counter' ? 'counterId' : source.kind === 'tier' ? 'tier' : null
  const allowed = ['kind', 'metric', ...(named ? [named] : [])]
  if (Object.keys(source).some((key) => !allowed.includes(key)) || (named && (typeof source[named] !== 'string' || !NAME.test(source[named])))) throw new TypeError('A SAP requirement source has a field it does not use, or lacks the one it needs.')
  return Object.freeze({ id: item.id, ...(item.label ? { label: item.label.trim() } : {}), source: Object.freeze({ ...source }), operator: item.operator, value: item.value })
}

const resolveRenewalTerms = (input) => {
  if (!plain(input) || Object.keys(input).length > SAP_TERM_LIMITS.renewalTerms.max) throw new TypeError(`Renewal terms must be an object of at most ${SAP_TERM_LIMITS.renewalTerms.max} awards or kinds of award.`)
  return Object.freeze(Object.fromEntries(Object.entries(input).map(([key, terms]) => {
    if (!key.trim() || key.length > 80 || UNSAFE_KEYS.includes(key)) throw new TypeError('A renewal term must be named by an award or a kind of award.')
    if (!plain(terms) || !Object.keys(terms).length || Object.keys(terms).some((field) => !['minGpa', 'minPace'].includes(field))) throw new TypeError(`Renewal terms for ${key} must set minGpa or minPace only.`)
    if ((terms.minGpa !== undefined && !inRange(terms.minGpa, { min: 0, max: 4 })) || (terms.minPace !== undefined && !inRange(terms.minPace, { min: 0, max: 100 }))) throw new TypeError(`Renewal terms for ${key} must keep GPA within 0 to 4 and pace within 0 to 100.`)
    return [key, Object.freeze({ ...terms })]
  })))
}

export const resolveSapThresholds = (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !['minGpa', 'minPace', 'maxAttemptedCredits', 'requirements', 'renewalTerms'].includes(key))) throw new TypeError('SAP thresholds must contain only minGpa, minPace, maxAttemptedCredits, requirements and renewalTerms.')
  const { maxAttemptedCredits, requirements, renewalTerms, ...gates } = input
  const rule = { ...DEFAULT_SAP_THRESHOLDS, ...gates }
  if (!Number.isFinite(rule.minGpa) || rule.minGpa < 0 || rule.minGpa > 4 || !Number.isFinite(rule.minPace) || rule.minPace < 0 || rule.minPace > 100) throw new TypeError('SAP GPA must be from 0 to 4 and pace from 0 to 100.')
  if (maxAttemptedCredits !== undefined) {
    if (!inRange(maxAttemptedCredits, SAP_TERM_LIMITS.maxAttemptedCredits)) throw new TypeError(`The maximum timeframe must be a number of credits from ${SAP_TERM_LIMITS.maxAttemptedCredits.min} to ${SAP_TERM_LIMITS.maxAttemptedCredits.max}.`)
    rule.maxAttemptedCredits = maxAttemptedCredits
  }
  if (requirements !== undefined) {
    if (!Array.isArray(requirements) || requirements.length > SAP_TERM_LIMITS.requirements.max) throw new TypeError(`SAP requirements must be a list of at most ${SAP_TERM_LIMITS.requirements.max}.`)
    const list = requirements.map(resolveRequirement)
    if (new Set(list.map((item) => item.id)).size !== list.length) throw new TypeError('SAP requirement ids must be unique.')
    rule.requirements = Object.freeze(list)
  }
  if (renewalTerms !== undefined) rule.renewalTerms = resolveRenewalTerms(renewalTerms)
  return Object.freeze(rule)
}

/**
 * Split a resolved institution SAP rule into what the eligibility service takes: the GPA and pace rule, the maximum
 * timeframe (off until set), further counter or tier requirements, and per-award renewal terms.
 */
export const sapEligibilityOptions = (input = {}) => {
  const { maxAttemptedCredits, requirements = [], renewalTerms = {}, ...rule } = resolveSapThresholds(input)
  return Object.freeze({ rule: Object.freeze(rule), timeframe: maxAttemptedCredits === undefined ? null : Object.freeze({ maxAttemptedCredits }), requirements, renewalTerms })
}

/** Use server-held standing, never a GPA or pace supplied by a proposal's author. */
export const createInstitutionSapPolicies = (input = {}) => {
  const rule = resolveSapThresholds(input)
  return [
    ['gpa', 'gpa', rule.minGpa], ['pace', 'pace', rule.minPace],
  ].map(([id, metric, value]) => policy({
    id: `institution.sap.${id}`, title: `Institution SAP ${id} requirement`,
    kind: 'eligibility', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.student-aid.aid-appeal', 'highered.aid-eligibility.exception-review'] },
    appliesWhen: 'conditions_unmet',
    conditions: [{ source: { path: `server.sap.${metric}` }, operator: 'gte', value }],
    objective: 'Standing below institution SAP thresholds or missing standing requires financial aid review.',
    explanation: 'The institution SAP requirement is not met or standing is unavailable; a financial-aid reviewer must decide.',
  }))
}
