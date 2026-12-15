import { HEALTH_CONSENT_SCOPE, HEALTH_READ_CONSENT, HEALTH_WORK_UNITS } from './student-health.js'
export { HEALTH_READ_CONSENT }
import { createPolicy, validatePolicy } from './policy.js'
import { SUPPORT_APPOINTMENT_CONSENT_SCOPE, SUPPORT_APPOINTMENT_UNITS } from './support-appointment-consent.js'
import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from './gw-mcp-work-units.js'

/**
 * Versioned institutional policy data. Numeric gates and read-side exception
 * flags are evaluated by the shared decision point against trusted server facts.
 * A flag never authorizes a write; proposal approval remains a human decision.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const SERVICES_POLICIES = Object.freeze([
  ...[...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => ['support', 'student-id', 'people'].includes(unit.moduleId)).flatMap((unit) => [
    policy({ id: `${unit.id}.owner`, title: unit.label, kind: unit.id.endsWith('.case-consent') ? 'autonomy' : 'approval_threshold', effect: unit.id.endsWith('.case-consent') ? 'allow' : 'require_approval', approverRole: unit.id.endsWith('.case-consent') ? null : unit.role,
      appliesTo: { workUnitIds: [unit.id] }, objective: 'Only a named owning-service human decides persisted outcomes.', explanation: `Requires ${unit.role}; approval alone is not an outcome.` }),
    ...(unit.id === 'highered.support.case-route' ? [policy({ id: `${unit.id}.consent`, title: 'Routing needs current student consent', kind: 'consent', effect: 'require_consent', consentScope: 'support-referral', appliesTo: { workUnitIds: [unit.id] }, objective: 'A case does not leave its office without consent.', explanation: 'Current platform consent and case-specific consent are both required.' })] : []),
  ]),
  // 8.27.40: the owning staff role approves a student's confirmed support appointment request; an advisor for advising, a support coach for the rest.
  ...[['advising', 'advisor', ['advising']], ['support', 'support-coach', ['learning-center', 'tutoring']]].map(([label, role, types]) => policy({
    id: `support.appointment-requests.${label}`,
    title: `${role === 'advisor' ? 'An advisor' : 'A support coach'} decides ${label === 'advising' ? 'advising' : 'learning center and tutoring'} appointment requests`,
    kind: 'approval_threshold', effect: 'require_approval', approverRole: role,
    appliesTo: { workUnitIds: ['highered.support.appointment-booking', 'highered.support.appointment-reschedule', 'highered.support.appointment-cancel'] },
    conditions: [{ source: { path: 'action.type' }, operator: 'in', value: types }],
    objective: 'A student\u2019s support appointment is booked, moved or cancelled only after the owning staff role decides it.',
    explanation: `Requires ${role}; the student confirmed the request and nobody decides their own.`,
    dependsOn: [{ type: 'module', id: 'support' }, { type: 'role', id: role }],
  })),
  // 8.27.46: sharing a support appointment request with the deciding staff needs the student's own consent. No default is granted: the college requires it, so it is off until the student turns it on.
  policy({
    id: 'support.appointment-requests.consent',
    title: 'Sharing a support appointment request with staff needs the student\u2019s consent',
    kind: 'consent', effect: 'require_consent', consentScope: SUPPORT_APPOINTMENT_CONSENT_SCOPE,
    appliesTo: { workUnitIds: [...SUPPORT_APPOINTMENT_UNITS] },
    objective: 'A booking, move or cancel reaches the advisor or support coach only with the student\u2019s consent.',
    explanation: 'The student turns on sharing support appointments in their privacy settings; until then nothing is sent to staff.',
    dependsOn: [{ type: 'module', id: 'support' }],
  }),
  policy({
    id: 'student-health.record-consent',
    title: 'Health requests need the student’s consent',
    kind: 'consent', effect: 'require_consent', consentScope: HEALTH_CONSENT_SCOPE,
    appliesTo: { workUnitIds: HEALTH_WORK_UNITS.slice(2) },
    objective: 'Health status is used only with the subject’s consent.',
    explanation: 'The student must consent before a health request is prepared.',
    dependsOn: [{ type: 'module', id: 'student-health' }],
  }),
  policy({
    id: 'support.referral-consent',
    title: 'Sharing a case with another office needs the student’s consent',
    kind: 'consent', effect: 'require_consent', consentScope: 'support-referral',
    appliesTo: { workUnitIds: ['highered.support.referral'] },
    objective: 'A referral moves what a student told one office to another, so the student says yes first.',
    explanation: 'A referral to counseling or accessibility services needs the student’s consent to share the case.',
    dependsOn: [{ type: 'module', id: 'support' }],
  }),
  policy({
    id: 'support.referral-coach',
    title: 'A support coach decides referrals',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'support-coach',
    appliesTo: { workUnitIds: ['highered.support.referral'] },
    objective: 'A warm handoff to another office is a commitment the coach makes on the student’s behalf.',
    explanation: 'A referral needs a support coach, with the case it comes from.',
    dependsOn: [{ type: 'module', id: 'support' }, { type: 'role', id: 'support-coach' }],
  }),
  policy({
    id: 'student-health.accommodation-note-health-staff',
    title: 'Health staff decide absence notes and accommodations',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'health-staff',
    appliesTo: { workUnitIds: ['highered.student-health.accommodation-note'] },
    objective: 'A note or accommodation rests on clinical information that only health staff may see.',
    explanation: 'An absence note or health accommodation needs health staff.',
    dependsOn: [{ type: 'module', id: 'student-health' }, { type: 'role', id: 'health-staff' }],
  }),
  policy({
    id: 'student-id.replacement-id-office',
    title: 'The ID office decides replacement cards and access fixes',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'id-office',
    appliesTo: { workUnitIds: ['highered.identity.replacement', 'highered.identity.access-issue'] },
    objective: 'A new card or a change to what a card opens is issued by the office that proofs identity.',
    explanation: 'A replacement card or an access fix needs the ID office.',
    dependsOn: [{ type: 'module', id: 'student-id' }, { type: 'role', id: 'id-office' }],
  }),
  policy({
    id: 'people.role-request-institution-admin',
    title: 'The institution administrator decides role requests',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'institution-admin',
    appliesTo: { workUnitIds: ['highered.people.role-request'] },
    objective: 'A role changes what a person can reach, so someone other than the requesting department decides, after the separation check.',
    explanation: 'A role grant or removal needs the institution administrator.',
    dependsOn: [{ type: 'module', id: 'people' }, { type: 'role', id: 'institution-admin' }],
  }),
  policy({
    id: 'people.access-review-department-admin',
    title: 'A department administrator certifies access within the department',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'department-admin',
    appliesTo: { workUnitIds: ['highered.people.access-review'] },
    objective: 'The people who know who still needs a role are the ones who certify it, on a schedule.',
    explanation: 'An access review needs the department administrator whose staff it covers.',
    dependsOn: [{ type: 'module', id: 'people' }, { type: 'role', id: 'department-admin' }],
  }),
  policy({
  "id": "support.wait-rule",
  "title": "An open support case waiting more than seven days needs attention",
  "kind": "eligibility",
  "effect": "flag",
  "appliesTo": {
    "workUnitIds": [
      "highered.support.case-status"
    ],
    "effects": [
      "read"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.support.daysOpen"
      },
      "operator": "gt",
      "value": 7
    }
  ],
  "explanation": "An open support case waiting more than seven days needs attention.",
  "objective": "An open support case waiting more than seven days needs attention."
}),
  policy({
  "id": "student-id.issue-sync-rule",
  "title": "A card needs housing and dining access synchronized before it is ready to issue",
  "kind": "eligibility",
  "effect": "flag",
  "appliesTo": {
    "workUnitIds": [
      "highered.identity.credential-status"
    ],
    "effects": [
      "read"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.identity.housingSynced"
      },
      "operator": "equals",
      "value": true
    },
    {
      "source": {
        "path": "server.identity.diningSynced"
      },
      "operator": "equals",
      "value": true
    }
  ],
  "explanation": "A card needs housing and dining access synchronized before it is ready to issue.",
  "objective": "A card needs housing and dining access synchronized before it is ready to issue.",
  "appliesWhen": "conditions_unmet"
}),

])

export const SERVICES_POLICY_IDS = Object.freeze(SERVICES_POLICIES.map((item) => item.id))

export const validateServicesPolicies = (policies = SERVICES_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}

/** A protected floor plus the institution's additional separation-of-duties pairs. */
export const PROTECTED_DUTY_PAIRS = Object.freeze([
  Object.freeze(['aid-officer', 'bursar']),
  Object.freeze(['registrar', 'admissions-reader']),
  Object.freeze(['compliance-officer', 'it-administrator']),
])
export const resolveDutyMatrix = (pairs = PROTECTED_DUTY_PAIRS) => {
  if (!Array.isArray(pairs)) throw new TypeError('The duty matrix must be an array of role pairs.')
  const result = PROTECTED_DUTY_PAIRS.map((pair) => [...pair])
  const seen = new Set()
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some((role) => typeof role !== 'string' || !/^[a-z][a-z0-9_-]{0,79}$/.test(role)) || pair[0] === pair[1]) throw new TypeError('Each duty pair must name two different role identifiers.')
    const key = [...pair].sort().join('|')
    if (seen.has(key)) throw new TypeError('Duplicate duty pair.')
    seen.add(key)
    if (!result.some((item) => item.every((role) => pair.includes(role)))) result.push([...pair])
  }
  return Object.freeze(result.map((pair) => Object.freeze(pair)))
}

/**
 * How often a scope's access is reviewed, and how long after the due date it counts as overdue. The limits are
 * fixed here; an institution chooses values inside them, so a cadence cannot be loosened away.
 */
export const DEFAULT_REVIEW_RULE = Object.freeze({ intervalDays: 90, graceDays: 14 })
export const REVIEW_RULE_LIMITS = Object.freeze({
  intervalDays: Object.freeze({ min: 30, max: 365 }),
  graceDays: Object.freeze({ min: 0, max: 30 }),
})

/** Whole days inside the limits, or the reasons they are not. */
export const reviewRuleErrors = (rule) => {
  const errors = []
  for (const [key, { min, max }] of Object.entries(REVIEW_RULE_LIMITS)) {
    if (!Number.isInteger(rule?.[key]) || rule[key] < min || rule[key] > max) errors.push(`${key} is a whole number of days from ${min} to ${max}.`)
  }
  return errors
}

/** The cadence in force: the defaults, with any named field replaced. Unknown fields and values outside the limits are refused. */
export const resolveReviewRule = (input) => {
  if (input === undefined || input === null) return DEFAULT_REVIEW_RULE
  if (typeof input !== 'object' || Array.isArray(input)) throw new TypeError('The review cadence must be an object.')
  const unknown = Object.keys(input).filter((key) => !(key in DEFAULT_REVIEW_RULE))
  if (unknown.length) throw new TypeError(`Unknown review cadence field: ${unknown[0]}.`)
  const rule = { ...DEFAULT_REVIEW_RULE, ...input }
  const errors = reviewRuleErrors(rule)
  if (errors.length) throw new TypeError(errors[0])
  return Object.freeze(rule)
}
