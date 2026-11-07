import { createPolicy, validatePolicy } from './policy.js'
import { OWNER_DECISION_UNITS, OWNER_INTAKE_UNITS } from './gw-mcp-work-units.js'

/**
 * Versioned institutional policy data. Numeric gates and read-side exception
 * flags are evaluated by the shared decision point against trusted server facts.
 * A flag never authorizes a write; proposal approval remains a human decision.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const CAMPUS_POLICIES = Object.freeze([
  ...[...OWNER_DECISION_UNITS, ...OWNER_INTAKE_UNITS].filter((unit) => ['dorms', 'parking', 'safety', 'campus-life'].includes(unit.moduleId)).map((unit) => policy({
    id: `${unit.id}.owner`, title: unit.label, kind: 'approval_threshold', effect: 'require_approval', approverRole: unit.role,
    appliesTo: { workUnitIds: [unit.id] }, objective: 'A named owning-service human decides before any durable outcome is emitted.', explanation: `Requires ${unit.role}; requests and approvals are not physical outcomes.`,
  })),
  policy({
    id: 'housing.requests-housing-coordinator',
    title: 'The housing coordinator decides maintenance and visitor requests',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'housing-coordinator',
    appliesTo: { workUnitIds: ['highered.housing.maintenance-request', 'highered.housing.visitor-registration'] },
    objective: 'A repair order or an overnight visitor commits staff time and affects roommates, so the office that runs the halls decides.',
    explanation: 'A maintenance request or a visitor registration needs the housing coordinator.',
    dependsOn: [{ type: 'module', id: 'dorms' }, { type: 'role', id: 'housing-coordinator' }],
  }),
  policy({
    id: 'dining.plan-dining-manager',
    title: 'The dining manager decides plan changes and dietary accommodations',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'dining-manager',
    appliesTo: { workUnitIds: ['highered.dining.plan-change', 'highered.dining.dietary-accommodation'] },
    objective: 'A plan change moves money and an accommodation changes what the kitchen prepares, so the dining office decides.',
    explanation: 'A meal-plan change or a dietary accommodation needs the dining manager.',
    dependsOn: [{ type: 'module', id: 'food-plans' }, { type: 'role', id: 'dining-manager' }],
  }),
  policy({
    id: 'parking.permit-parking-manager',
    title: 'The parking manager decides permits and visitor parking',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'parking-manager',
    appliesTo: { workUnitIds: ['highered.parking.permit-request', 'highered.parking.visitor-parking'] },
    objective: 'Permits are a limited supply set against lot capacity, so the parking office allocates them.',
    explanation: 'A permit request or a visitor pass needs the parking manager.',
    dependsOn: [{ type: 'module', id: 'parking' }, { type: 'role', id: 'parking-manager' }],
  }),
  policy({
    id: 'parking.citation-appeal-student-affairs',
    title: 'Student affairs decides citation appeals',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'student-affairs',
    appliesTo: { workUnitIds: ['highered.parking.citation'] },
    objective: 'The office that issued a citation does not decide its appeal.',
    explanation: 'A citation appeal needs student affairs, not the parking office that issued it.',
    dependsOn: [{ type: 'module', id: 'parking' }, { type: 'role', id: 'student-affairs' }],
  }),
  policy({
    id: 'safety.requests-safety-responder',
    title: 'A safety responder takes escorts, reports and lost property',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'safety-responder',
    appliesTo: { workUnitIds: ['highered.safety.escort-request', 'highered.safety.incident-report', 'highered.safety.lost-property'] },
    objective: 'A responder accepts the work and owns the follow-up, so nothing waits in an unmonitored queue.',
    explanation: 'An escort request, an incident report or a lost-property report needs a safety responder.',
    dependsOn: [{ type: 'module', id: 'safety' }, { type: 'role', id: 'safety-responder' }],
  }),
  policy({
    id: 'campus-life.campus-message-student-affairs',
    title: 'Student affairs approves campus announcements',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'student-affairs',
    appliesTo: { workUnitIds: ['highered.campus-life.campus-message'] },
    objective: 'A message to a whole audience speaks for the institution, so someone other than the author approves it.',
    explanation: 'A campus announcement needs student affairs, who sees the audience size and the screening result first.',
    dependsOn: [{ type: 'module', id: 'campus-life' }, { type: 'role', id: 'student-affairs' }],
  }),
  policy({
    id: 'campus-life.club-membership-events-moderator',
    title: 'The events moderator decides club membership requests',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'events-moderator',
    appliesTo: { workUnitIds: ['highered.campus-life.club-membership'] },
    objective: 'A club may have a cap or a requirement, so someone who knows the organizations decides.',
    explanation: 'A club membership request needs the events moderator.',
    dependsOn: [{ type: 'module', id: 'campus-life' }, { type: 'role', id: 'events-moderator' }],
  }),
  policy({
  "id": "housing.accessible-reserve",
  "title": "Keep two accessible beds available before general assignment",
  "kind": "eligibility",
  "effect": "flag",
  "appliesTo": {
    "workUnitIds": [
      "highered.housing.available-rooms"
    ],
    "effects": [
      "read"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.housing.openAccessible"
      },
      "operator": "lt",
      "value": 2
    }
  ],
  "explanation": "Keep two accessible beds available before general assignment.",
  "objective": "Keep two accessible beds available before general assignment."
}),
  policy({
  "id": "dining.pace-tolerance",
  "title": "A dining account more than fifteen percentage points from term pace needs attention",
  "kind": "eligibility",
  "effect": "flag",
  "appliesTo": {
    "workUnitIds": [
      "highered.dining.meal-plan-balance"
    ],
    "effects": [
      "read"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.dining.absolutePaceGapPct"
      },
      "operator": "gt",
      "value": 15
    }
  ],
  "explanation": "A dining account more than fifteen percentage points from term pace needs attention.",
  "objective": "A dining account more than fifteen percentage points from term pace needs attention."
}),
  policy({
  "id": "parking.crowded-threshold",
  "title": "A parking lot at ninety percent occupancy or more is crowded",
  "kind": "eligibility",
  "effect": "flag",
  "appliesTo": {
    "workUnitIds": [
      "highered.parking.availability"
    ],
    "effects": [
      "read"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.parking.occupancyPct"
      },
      "operator": "gte",
      "value": 90
    }
  ],
  "explanation": "A parking lot at ninety percent occupancy or more is crowded.",
  "objective": "A parking lot at ninety percent occupancy or more is crowded."
}),
  policy({
  "id": "safety.escalation-window",
  "title": "A follow-up at least twenty-four hours overdue needs escalation",
  "kind": "time_window",
  "effect": "flag",
  "appliesTo": {
    "workUnitIds": [
      "highered.safety.incident-status"
    ],
    "effects": [
      "read"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.safety.hoursLate"
      },
      "operator": "gte",
      "value": 24
    }
  ],
  "explanation": "A follow-up at least twenty-four hours overdue needs escalation.",
  "objective": "A follow-up at least twenty-four hours overdue needs escalation."
}),

])

export const CAMPUS_POLICY_IDS = Object.freeze(CAMPUS_POLICIES.map((item) => item.id))

export const validateCampusPolicies = (policies = CAMPUS_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}

/** Institution conduct standard. Matching raises attention; it never authorizes publication. */
export const DEFAULT_CONDUCT_STANDARD = Object.freeze({
  riskTerms: Object.freeze(['hate', 'harass', 'threat', 'attack', 'violent', 'discriminatory', 'illegal', 'sexual', 'explicit', 'bribe', 'blackmail', 'pressure', 'unsafe']),
  highRiskTermCount: 1,
})
export const resolveConductStandard = (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !['riskTerms', 'highRiskTermCount'].includes(key))) throw new TypeError('Conduct standard must contain only riskTerms and highRiskTermCount.')
  const rule = { ...DEFAULT_CONDUCT_STANDARD, ...input }
  if (!Array.isArray(rule.riskTerms) || rule.riskTerms.length > 200 || rule.riskTerms.some((term) => typeof term !== 'string' || !term.trim() || term.length > 100)) throw new TypeError('Conduct terms must be nonempty text of at most 100 characters, with at most 200 terms.')
  if (!Number.isInteger(rule.highRiskTermCount) || rule.highRiskTermCount < 0 || rule.highRiskTermCount > 200) throw new TypeError('The high-risk term count must be an integer from 0 to 200.')
  return Object.freeze({ riskTerms: Object.freeze([...new Set(rule.riskTerms.map((term) => term.trim().toLowerCase()))]), highRiskTermCount: rule.highRiskTermCount })
}

/**
 * The campus rules an institution may set, with the limits fixed here. A roommate rule weighs habits, a fine rule says when
 * a late fee starts, a disclosure rule says how long shared incident fields stay visible, and a moderation rule says how
 * many reports send a post to a reviewer. An institution chooses values inside the limits, so none can be loosened away.
 */
const bounds = (min, max) => Object.freeze({ min, max })

export const DEFAULT_CAMPUS_RULES = Object.freeze({
  roommate: Object.freeze({ sleepWeight: 3, cleanlinessWeight: 2, guestsWeight: 1, minScore: 60 }),
  fine: Object.freeze({ lateAfterDays: 30, lateFeePct: 25 }),
  disclosure: Object.freeze({ validHours: 72 }),
  moderation: Object.freeze({ reviewAfterReports: 3 }),
})

export const CAMPUS_RULE_LIMITS = Object.freeze({
  roommate: Object.freeze({ sleepWeight: bounds(1, 5), cleanlinessWeight: bounds(1, 5), guestsWeight: bounds(1, 5), minScore: bounds(40, 90) }),
  fine: Object.freeze({ lateAfterDays: bounds(7, 90), lateFeePct: bounds(0, 100) }),
  disclosure: Object.freeze({ validHours: bounds(1, 168) }),
  moderation: Object.freeze({ reviewAfterReports: bounds(1, 10) }),
})

/** Whole numbers inside the limits for one rule, or the reasons they are not. */
export const campusRuleErrors = (name, rule) => Object.entries(CAMPUS_RULE_LIMITS[name] ?? {})
  .filter(([key, { min, max }]) => !Number.isInteger(rule?.[key]) || rule[key] < min || rule[key] > max)
  .map(([key, { min, max }]) => `${name}.${key} is a whole number from ${min} to ${max}.`)

/** The rules in force: the defaults, with any named field replaced. Unknown rules or fields and values outside the limits are refused. */
export const resolveCampusRules = (input) => {
  if (input === undefined || input === null) return DEFAULT_CAMPUS_RULES
  if (typeof input !== 'object' || Array.isArray(input)) throw new TypeError('The campus rules must be an object.')
  const unknownRule = Object.keys(input).find((name) => !(name in DEFAULT_CAMPUS_RULES))
  if (unknownRule) throw new TypeError(`Unknown campus rule: ${unknownRule}.`)
  const resolved = {}
  for (const [name, defaults] of Object.entries(DEFAULT_CAMPUS_RULES)) {
    const given = input[name]
    if (given !== undefined && (given === null || typeof given !== 'object' || Array.isArray(given))) throw new TypeError(`The ${name} rule must be an object.`)
    const unknown = Object.keys(given ?? {}).find((key) => !(key in defaults))
    if (unknown) throw new TypeError(`Unknown ${name} rule field: ${unknown}.`)
    const rule = { ...defaults, ...(given ?? {}) }
    const errors = campusRuleErrors(name, rule)
    if (errors.length) throw new TypeError(errors[0])
    resolved[name] = Object.freeze(rule)
  }
  return Object.freeze(resolved)
}
