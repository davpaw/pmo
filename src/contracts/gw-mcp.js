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

export const WORKSPACE_SERVICE_IDS = Object.freeze([
  'admissions', 'recruiting', 'enrollment', 'registration', 'academics',
  'people', 'programs', 'records', 'finances', 'support', 'student-health',
  'dorms', 'food-plans', 'student-id', 'parking', 'safety', 'operations',
  'compliance', 'reports',
])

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

const isKnownChannel = (channel) => INTERFACE_CHANNELS.includes(channel)
const isKnownWorkspace = (workspaceId) => WORKSPACE_SERVICE_IDS.includes(workspaceId)
const allowedScope = (scopes, required) => scopes.includes('highered:*') || scopes.includes(required)

/**
 * Normalize an interface request before it is sent to a model or gateway.
 * Authentication and authorization deliberately happen before prompt/context
 * construction, so an untrusted caller cannot use conversational phrasing to
 * discover a record they could not retrieve through an ordinary API.
 */
export const authorizeGatewayMcpRequest = ({
  session = {}, workspaceId = '', channel = 'web', mode = 'answer', question = '',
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

  return {
    allowed: true,
    operation,
    scope,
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
  nonNegotiables: [
    'Authenticate and authorize before assembling model context or calling a tool.',
    'Return citations, a next action, and an authorization trace for every institutional answer.',
    'Treat model output as a proposal; write actions require service validation, authorization, and audit evidence.',
    'Use consented notification channels only for material changes, exceptions, deadlines, or requested follow-up.',
  ],
})
