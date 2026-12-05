import { LIFECYCLE_DECISION_UNITS } from './gw-mcp-work-units.js'
import { resolveSapThresholds } from './money-policies.js'
import { resolveDutyMatrix, resolveReviewRule } from './services-policies.js'
import { resolveConductStandard, resolveCampusRules } from './campus-policies.js'
import { createPolicy, validatePolicy } from './policy.js'

/**
 * Approval policies for the front-door modules: recruiting, admissions and
 * enrollment. They are data, so an office can change who signs off without a
 * code change. They are stand-ins until the owning offices publish their own,
 * the same status as the program-change policies in @highered/agent-runtime.
 *
 * Two rules the platform already enforces apply on top of these: the person who
 * requested a proposal cannot approve it, and a person a request is about
 * cannot approve it.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const FRONT_DOOR_POLICIES = Object.freeze([
  ...LIFECYCLE_DECISION_UNITS.filter(unit => !unit.selfService && ['admissions', 'enrollment'].includes(unit.moduleId) && !['highered.admissions.decision', 'highered.admissions.decision-appeal'].includes(unit.id)).map(unit => policy({
    id: `lifecycle.${unit.id}.approval`, title: `Independent approval: ${unit.label}`,
    kind: 'approval_threshold', effect: 'require_approval', approverRole: unit.role,
    appliesTo: { workUnitIds: [unit.id] }, objective: 'The owning office reviews the current record before a durable lifecycle change.',
    explanation: 'The requester and subject cannot approve their own change; execution rechecks the observed record revision.',
  })),

  policy({
    id: 'front-door.admissions-decision-confirm',
    title: 'A director confirms every admissions decision',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'admissions-director',
    appliesTo: { workUnitIds: ['highered.admissions.decision'] },
    objective: 'No applicant is admitted, waitlisted or denied on one person’s or one model’s recommendation alone.',
    explanation: 'A reader prepares the recommendation; an admissions director confirms it before anything is recorded.',
    dependsOn: [{ type: 'module', id: 'admissions' }, { type: 'role', id: 'admissions-director' }],
  }),
  policy({
    id: 'front-door.admissions-appeal-review',
    title: 'A director reviews decision appeals',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'admissions-director',
    appliesTo: { workUnitIds: ['highered.admissions.decision-appeal'] },
    objective: 'An appeal is decided by someone other than the reader who made the original recommendation.',
    explanation: 'A decision review request goes to an admissions director.',
    dependsOn: [{ type: 'module', id: 'admissions' }, { type: 'role', id: 'admissions-director' }],
  }),
  policy({
    id: 'front-door.recruiting-campaign-approval',
    version: 2,
    conditions: [{"source": {"path": "server.recruiting.pool"}, "operator": "equals", "value": "prospects"}, {"source": {"path": "server.recruiting.audienceSize"}, "operator": "gte", "valueFrom": {"path": "server.recruiting.autoSendBelow"}}],
    title: 'An enrollment manager approves campaigns and outreach',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'enrollment-manager',
    appliesTo: { workUnitIds: ['highered.recruiting.campaign', 'highered.recruiting.outreach'] },
    objective: 'Prospects are contacted only by a campaign a manager has seen, with its audience and exclusions.',
    explanation: 'A campaign or an outreach message needs an enrollment manager before it can be sent.',
    dependsOn: [{ type: 'module', id: 'recruiting' }, { type: 'role', id: 'enrollment-manager' }],
  }),
  policy({
    id: 'front-door.recruiting-duplicate-merge',
    title: 'A second recruiter confirms a duplicate merge',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'recruiter',
    appliesTo: { workUnitIds: ['highered.recruiting.duplicate-resolution'] },
    objective: 'A merge combines two people’s records and is hard to undo, so a second person looks first.',
    explanation: 'Merging prospect records needs a recruiter other than the one who proposed it.',
    dependsOn: [{ type: 'module', id: 'recruiting' }, { type: 'role', id: 'recruiter' }],
  }),
  policy({
    id: 'front-door.enrollment-offer-strategy-manager',
    title: 'An enrollment manager approves offer strategy',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'enrollment-manager',
    appliesTo: { workUnitIds: ['highered.enrollment.offer-strategy'] },
    objective: 'A change to offers, deadlines or aid-lift is owned by the person accountable for the class.',
    explanation: 'An offer or aid-lift strategy needs an enrollment manager.',
    dependsOn: [{ type: 'module', id: 'enrollment' }, { type: 'role', id: 'enrollment-manager' }],
  }),
  policy({
    id: 'front-door.enrollment-offer-strategy-aid',
    title: 'Financial aid reviews any aid spend in an offer strategy',
    kind: 'approval_threshold', effect: 'require_approval', approverRole: 'financial_aid_reviewer',
    appliesTo: { workUnitIds: ['highered.enrollment.offer-strategy'] },
    objective: 'Aid is committed only by the office that owns the aid budget.',
    explanation: 'An offer strategy that adds aid also needs a financial-aid reviewer.',
    dependsOn: [{ type: 'module', id: 'student-aid' }, { type: 'role', id: 'financial_aid_reviewer' }],
  }),
  policy({
  "id": "front-door.recruiting-workforce-approval",
  "title": "A talent lead approves every workforce campaign",
  "kind": "approval_threshold",
  "effect": "require_approval",
  "appliesTo": {
    "workUnitIds": [
      "highered.recruiting.campaign",
      "highered.recruiting.outreach"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.recruiting.pool"
      },
      "operator": "equals",
      "value": "candidates"
    }
  ],
  "explanation": "A talent lead approves every workforce campaign.",
  "objective": "A talent lead approves every workforce campaign.",
  "approverRole": "talent-lead"
}),
  policy({
  "id": "front-door.recruiting-small-campaign-adoption",
  "title": "A recruiter adopts a below-limit student campaign",
  "kind": "approval_threshold",
  "effect": "require_approval",
  "appliesTo": {
    "workUnitIds": [
      "highered.recruiting.campaign",
      "highered.recruiting.outreach"
    ]
  },
  "conditions": [
    {
      "source": {
        "path": "server.recruiting.pool"
      },
      "operator": "equals",
      "value": "prospects"
    },
    {
      "source": {
        "path": "server.recruiting.audienceSize"
      },
      "operator": "lt",
      "valueFrom": {
        "path": "server.recruiting.autoSendBelow"
      }
    }
  ],
  "explanation": "A recruiter adopts a below-limit student campaign.",
  "objective": "A recruiter adopts a below-limit student campaign.",
  "approverRole": "recruiter"
}),

])

export const FRONT_DOOR_POLICY_IDS = Object.freeze(FRONT_DOOR_POLICIES.map((item) => item.id))

export const validateFrontDoorPolicies = (policies = FRONT_DOOR_POLICIES) => {
  const ids = new Set()
  const errors = []
  for (const item of policies) {
    errors.push(...validatePolicy(item))
    if (ids.has(item.id)) errors.push(`duplicate policy id: ${item.id}`)
    ids.add(item.id)
  }
  return errors
}

/** Institution-owned recommendation criteria; a person still records every decision. */
export const DEFAULT_ADMISSIONS_CRITERIA = Object.freeze({ minGpa: 3.0 })
export const resolveAdmissionsCriteria = (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => key !== 'minGpa')) throw new TypeError('Admissions criteria must contain only minGpa.')
  const criteria = { ...DEFAULT_ADMISSIONS_CRITERIA, ...input }
  if (!Number.isFinite(criteria.minGpa) || criteria.minGpa < 0 || criteria.minGpa > 4) throw new TypeError('Admissions minGpa must be from 0 to 4.')
  return Object.freeze(criteria)
}

/** Non-secret institution bootstrap data. Updates to published SAP policies use the policy lifecycle. */
export const resolveInstitutionPolicyData = (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !['version', 'admissions', 'sap', 'dutyMatrix', 'conduct', 'reviewCadence', 'campusRules'].includes(key))) throw new TypeError('Unknown institution policy data field.')
  if (input.version !== undefined && input.version !== 1) throw new TypeError('Institution policy data version must be 1.')
  return Object.freeze({
    version: 1,
    admissions: resolveAdmissionsCriteria(input.admissions),
    sap: resolveSapThresholds(input.sap),
    dutyMatrix: resolveDutyMatrix(input.dutyMatrix),
    conduct: resolveConductStandard(input.conduct),
    reviewCadence: resolveReviewRule(input.reviewCadence),
    campusRules: resolveCampusRules(input.campusRules),
  })
}
