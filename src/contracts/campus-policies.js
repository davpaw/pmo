import { createPolicy, validatePolicy } from './policy.js'

/**
 * Approval policies for the campus family. They are data, so an office can
 * change who signs off without a code change. Reserving a washer, messaging an
 * RA, RSVPing to an event and checking a balance are the student's own acts and
 * need no approver. Numeric limits (the accessible reserve, the pace tolerance,
 * the crowded threshold, the escalation window) are applied in the services and
 * the pilot; the platform policy below always names one approver.
 */
const policy = (overrides) => createPolicy({ effectiveFrom: '2026-01-01', authority: 'unit', ...overrides })

export const CAMPUS_POLICIES = Object.freeze([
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
