import {
  GW_MCP_DOMAIN_MODULES,
  GW_MCP_WORK_UNIT_REGISTRY,
  GW_MCP_WORK_UNIT_REGISTRY_VERSION,
} from './gw-mcp-work-units.js'

/**
 * GW MCP interface bridge.
 *
 * HigherEd owns identity, authorization, consent, policy, and its canonical
 * service contracts. GW MCP may connect those contracts to external systems
 * and NLP channels; it never becomes an authorization bypass or source of
 * institutional truth.
 */

export const GW_MCP_CONTRACT_VERSION = '2026-09-17.gw-mcp.v1'

export const INTERFACE_CHANNELS = Object.freeze([
  'web', 'sms', 'voice', 'email', 'agent-console', 'accessibility-device',
])

export const WORKSPACE_SERVICE_IDS = Object.freeze([...new Set(GW_MCP_DOMAIN_MODULES.map((module) => module.workspaceId))])

export const GW_MCP_TOOLS = Object.freeze([
  {
    name: 'highered.workspace.answer',
    purpose: 'Retrieve a cited, policy-scoped answer for a workspace question.',
    effect: 'read',
  },
  {
    name: 'highered.workspace.propose_action',
    purpose: 'Prepare a reversible, human-readable action proposal; never mutates a record.',
    effect: 'propose',
  },
  {
    name: 'highered.workspace.execute_action',
    purpose: 'Execute an already-approved service command with a full audit trace.',
    effect: 'write',
  },
  {
    name: 'highered.notification.subscribe',
    purpose: 'Register a consented channel notification for a meaningful state change.',
    effect: 'subscribe',
  },
])

// This registry is intentionally separate from a tool list. Tools describe
// how GW MCP speaks; this catalog names the HigherEd services it may call.
// Every service remains independently authorized by its workspace contract.
export const GW_MCP_SERVICE_REGISTRY_VERSION = '2026-09-23.work-units.v1'
export const GW_MCP_WORKSPACE_SERVICE_REGISTRY = Object.freeze([
  { id: 'highered.review.workspace.answer', workspaceId: 'review-workspace', liveData: false, label: 'Review workspace answer', path: '/v1/review/workspace/answer', operation: 'read' },
  { id: 'highered.admissions.application.answer', workspaceId: 'admissions', label: 'Application answer', path: '/v1/admissions/applications/answer', operation: 'read' },
  { id: 'highered.recruiting.cohort.answer', workspaceId: 'recruiting', label: 'Recruiting cohort answer', path: '/v1/recruiting/cohorts/answer', operation: 'read' },
  { id: 'highered.enrollment.offer.answer', workspaceId: 'enrollment', label: 'Offer strategy answer', path: '/v1/enrollment/offers/answer', operation: 'read' },
  { id: 'highered.registration.schedule.answer', workspaceId: 'registration', label: 'Schedule answer', path: '/v1/registration/schedules/answer', operation: 'read' },
  { id: 'highered.academics.progress.answer', workspaceId: 'academics', label: 'Academic progress answer', path: '/v1/academics/progress/answer', operation: 'read' },
  { id: 'highered.people.access.answer', workspaceId: 'people', label: 'People and access answer', path: '/v1/people/access/answer', operation: 'read' },
  { id: 'highered.programs.curriculum.answer', workspaceId: 'programs', label: 'Curriculum answer', path: '/v1/programs/curriculum/answer', operation: 'read' },
  { id: 'highered.records.authorized-answer', workspaceId: 'records', label: 'Authorized records answer', path: '/v1/records/authorized-answer', operation: 'read' },
  { id: 'highered.finance.account.answer', workspaceId: 'finances', label: 'Student account answer', path: '/v1/finances/accounts/answer', operation: 'read' },
  { id: 'highered.support.next-step.answer', workspaceId: 'support', label: 'Support next-step answer', path: '/v1/support/next-step/answer', operation: 'read' },
  { id: 'highered.health.authorized-answer', workspaceId: 'student-health', label: 'Authorized health answer', path: '/v1/student-health/authorized-answer', operation: 'read' },
  { id: 'highered.dorms.housing.answer', workspaceId: 'dorms', label: 'Housing answer', path: '/v1/housing/answer', operation: 'read' },
  { id: 'highered.dining.plan.answer', workspaceId: 'food-plans', label: 'Dining plan answer', path: '/v1/dining/plans/answer', operation: 'read' },
  { id: 'highered.identity.credential.answer', workspaceId: 'student-id', label: 'Credential answer', path: '/v1/identity/credentials/answer', operation: 'read' },
  { id: 'highered.parking.permit.answer', workspaceId: 'parking', label: 'Parking permit answer', path: '/v1/parking/permits/answer', operation: 'read' },
  { id: 'highered.safety.incident.answer', workspaceId: 'safety', label: 'Safety incident answer', path: '/v1/safety/incidents/answer', operation: 'read' },
  { id: 'highered.operations.exception.answer', workspaceId: 'operations', label: 'Operations exception answer', path: '/v1/operations/exceptions/answer', operation: 'read' },
  { id: 'highered.compliance.obligation.answer', workspaceId: 'compliance', label: 'Compliance obligation answer', path: '/v1/compliance/obligations/answer', operation: 'read' },
  { id: 'highered.analytics.question.answer', workspaceId: 'reports', label: 'Governed analytics answer', path: '/v1/reports/questions/answer', operation: 'read' },
  { id: 'highered.aid.eligibility.answer', workspaceId: 'aid-eligibility', label: 'Aid eligibility answer', path: '/v1/aid-eligibility/answer', operation: 'read' },
  { id: 'highered.student-aid.award.answer', workspaceId: 'student-aid', label: 'Student aid answer', path: '/v1/student-aid/awards/answer', operation: 'read' },
  { id: 'highered.catalog.course.answer', workspaceId: 'catalog', label: 'Catalog course answer', path: '/v1/catalog/courses/answer', operation: 'read' },
  { id: 'highered.schedule-optimizer.scenario.answer', workspaceId: 'schedule-optimizer', label: 'Schedule optimizer answer', path: '/v1/schedule-optimizer/scenarios/answer', operation: 'read' },
  { id: 'highered.campus-life.event.answer', workspaceId: 'campus-life', label: 'Campus-life answer', path: '/v1/campus-life/events/answer', operation: 'read' },
])

// The complete registry includes stable, module-owned work-unit API mappings.
// The smaller workspace registry above remains the showcase fixture surface.
export const GW_MCP_SERVICE_REGISTRY = Object.freeze([
  ...GW_MCP_WORKSPACE_SERVICE_REGISTRY,
  ...GW_MCP_WORK_UNIT_REGISTRY.map((unit) => ({
    id: unit.id,
    workspaceId: unit.workspaceId,
    moduleId: unit.moduleId,
    label: unit.label,
    path: unit.api.path,
    operation: unit.effect,
    status: unit.api.status,
    workUnitId: unit.id,
  })),
])

export const getGatewayMcpService = (serviceId = '') => {
  return GW_MCP_SERVICE_REGISTRY.find((service) => service.id === String(serviceId || '')) || null
}

const isKnownChannel = (channel) => INTERFACE_CHANNELS.includes(channel)
const isKnownWorkspace = (workspaceId) => WORKSPACE_SERVICE_IDS.includes(workspaceId)
const allowedScope = (scopes, required) => scopes.includes('highered:*') || scopes.includes(required)

/**
 * Enforce a decision from the policy decision point (@highered/policy-engine).
 * Proposing is blocked only by denial or missing consent; executing also
 * needs the decision to be executable (allowed, or approvals satisfied) and
 * never proceeds on a recommend-only outcome.
 */
const enforcePolicyDecision = (operation, decision) => {
  if (decision.outcome === 'deny') {
    return { code: 'POLICY_DENIED', reason: decision.denials?.[0]?.reason || 'Institutional policy does not permit this action.' }
  }
  if (decision.outcome === 'require_consent') {
    return { code: 'CONSENT_REQUIRED', reason: 'Record the required consent before continuing.' }
  }
  if (operation === 'write') {
    if (decision.outcome === 'recommend_only') {
      return { code: 'POLICY_RECOMMEND_ONLY', reason: 'Policy allows AI to recommend this action but not to carry it out.' }
    }
    if (decision.executable !== true) {
      return { code: 'APPROVAL_REQUIRED', reason: 'A required human approval has not been recorded.' }
    }
  }
  return null
}

/**
 * A record-changing call must run from an approved proposal. The grant comes
 * from the proposal service (@highered/proposals `getExecutionGrant`): it
 * names the workspaces the proposal covers and whether policy and approvals
 * are satisfied. The service re-checks policy at execution time; this gate
 * makes sure no write is even attempted without one.
 */
const enforceExecutionGrant = (workspaceId, grant, now) => {
  if (!grant || typeof grant !== 'object') {
    return { code: 'PROPOSAL_REQUIRED', reason: 'Record-changing actions must run from an approved proposal.' }
  }
  if (grant.status !== 'approved') {
    return { code: 'PROPOSAL_NOT_APPROVED', reason: 'The proposal has not been approved.' }
  }
  if (!grant.expiresAt || !(Date.parse(grant.expiresAt) > Date.parse(now))) {
    return { code: 'PROPOSAL_EXPIRED', reason: 'The approval has expired; submit the proposal again.' }
  }
  if (!Array.isArray(grant.workspaceIds) || !grant.workspaceIds.includes(workspaceId)) {
    return { code: 'PROPOSAL_SCOPE_MISMATCH', reason: 'The approved proposal does not cover this workspace.' }
  }
  if (!grant.decision || typeof grant.decision !== 'object') {
    return { code: 'PROPOSAL_NOT_APPROVED', reason: 'The approved proposal carries no policy decision.' }
  }
  return null
}

/**
 * Normalize an interface request before it is sent to a model or gateway.
 * Authentication and authorization deliberately happen before prompt/context
 * construction, so an untrusted caller cannot use conversational phrasing to
 * discover a record they could not retrieve through an ordinary API.
 */
export const authorizeGatewayMcpRequest = ({
  session = {}, workspaceId = '', channel = 'web', mode = 'answer', question = '', policyDecision = null,
  approvedProposal = null, now = new Date().toISOString(),
} = {}) => {
  const authenticated = session.authenticated === true
  const scopes = Array.isArray(session.scopes) ? session.scopes : []
  const normalizedWorkspace = String(workspaceId || '')
  const normalizedMode = ['answer', 'propose_action', 'execute_action', 'subscribe'].includes(mode) ? mode : 'answer'

  if (!authenticated) {
    return { allowed: false, code: 'AUTHENTICATION_REQUIRED', reason: 'Sign in before asking a question tied to institutional data.' }
  }
  if (!isKnownChannel(channel)) {
    return { allowed: false, code: 'CHANNEL_UNSUPPORTED', reason: 'This interface channel is not registered for the requested service.' }
  }
  if (!isKnownWorkspace(normalizedWorkspace)) {
    return { allowed: false, code: 'WORKSPACE_UNKNOWN', reason: 'The requested workspace has no published service contract.' }
  }
  const operation = normalizedMode === 'answer' ? 'read' : normalizedMode === 'propose_action' ? 'propose' : normalizedMode === 'execute_action' ? 'write' : 'subscribe'
  const scope = `highered:workspace:${normalizedWorkspace}:${operation}`
  if (!allowedScope(scopes, scope)) {
    return { allowed: false, code: 'AUTHORIZATION_DENIED', reason: 'Your role is not permitted to use this workspace operation.' }
  }
  if (operation === 'write' && session.stepUpVerified !== true) {
    return { allowed: false, code: 'STEP_UP_REQUIRED', reason: 'Confirm your identity before a record-changing action.' }
  }
  if (operation === 'subscribe' && session.notificationConsent !== true) {
    return { allowed: false, code: 'CONSENT_REQUIRED', reason: 'Choose a notification preference before subscribing.' }
  }
  if (operation === 'write') {
    const ungranted = enforceExecutionGrant(normalizedWorkspace, approvedProposal, now)
    if (ungranted) return { allowed: false, ...ungranted }
  }
  // A supplied decision is always enforced; an execute call falls back to the
  // decision embedded in its approved proposal. Proposing still works without
  // one, so `policyEvaluated` lets downstream layers see when none was.
  const decision = policyDecision || (operation === 'write' ? approvedProposal.decision : null)
  if (decision && (operation === 'propose' || operation === 'write')) {
    const blocked = enforcePolicyDecision(operation, decision)
    if (blocked) return { allowed: false, ...blocked }
  }

  return {
    allowed: true,
    operation,
    scope,
    policyEvaluated: Boolean(decision),
    question: String(question || '').trim().slice(0, 4000),
  }
}

/** Build the minimal, auditable MCP tool call for a conversational turn. */
export const buildGatewayMcpEnvelope = (request = {}) => {
  const authorization = authorizeGatewayMcpRequest(request)
  if (!authorization.allowed) {
    return { authorization, mcp: null }
  }
  const toolName = authorization.operation === 'read'
    ? 'highered.workspace.answer'
    : authorization.operation === 'propose'
      ? 'highered.workspace.propose_action'
      : authorization.operation === 'write'
        ? 'highered.workspace.execute_action'
        : 'highered.notification.subscribe'
  return {
    authorization,
    mcp: {
      protocol: 'MCP',
      server: 'GW MCP',
      tool: toolName,
      input: {
        contractVersion: GW_MCP_CONTRACT_VERSION,
        workspaceId: request.workspaceId,
        channel: request.channel || 'web',
        subject: { id: request.session?.subjectId || '', roles: request.session?.roles || [] },
        question: authorization.question,
        // Only explicitly approved context may accompany a conversational turn.
        contextScopes: request.contextScopes || [],
        requestedOutput: ['answer', 'citations', 'next_action', 'authorization_trace'],
      },
    },
  }
}

export const gwMcpIntegration = Object.freeze({
  name: 'GW MCP',
  role: 'Channel-neutral bridge from governed HigherEd services to external APIs and NLP interfaces.',
  contractVersion: GW_MCP_CONTRACT_VERSION,
  channels: INTERFACE_CHANNELS,
  tools: GW_MCP_TOOLS,
  serviceRegistryVersion: GW_MCP_SERVICE_REGISTRY_VERSION,
  services: GW_MCP_SERVICE_REGISTRY,
  workUnitRegistryVersion: GW_MCP_WORK_UNIT_REGISTRY_VERSION,
  workUnits: GW_MCP_WORK_UNIT_REGISTRY,
  nonNegotiables: [
    'Authenticate and authorize before assembling model context or calling a tool.',
    'Return citations, a next action, and an authorization trace for every institutional answer.',
    'Treat model output as a proposal; write actions require service validation, authorization, and audit evidence.',
    'Use consented notification channels only for material changes, exceptions, deadlines, or requested follow-up.',
  ],
})
