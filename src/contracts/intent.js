import { INTERFACE_CHANNELS } from './gw-mcp.js'

/**
 * Typed request captured from any channel before AI reasoning.
 *
 * An Intent says what the subject wants and under which constraints. It grants
 * nothing: authorization, policy, and approval are evaluated later against the
 * Proposal built from it. This is distinct from AI_ROUTER_INTENT_TYPES, which
 * classifies a model response rather than a user request.
 */
export const INTENT_CONTRACT_VERSION = '2026-10-17.intent.v1'

const text = (value) => String(value ?? '').trim()
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const newId = () => `intent-${globalThis.crypto.randomUUID()}`

export const createIntent = ({
  id = newId(),
  subject = {},
  channel = 'web',
  utterance = '',
  goal = '',
  constraints = [],
  targetEntities = [],
  consentScopes = [],
  createdAt = new Date().toISOString(),
} = {}) => ({
  schemaVersion: INTENT_CONTRACT_VERSION,
  id,
  subject: { id: text(subject.id), roles: [...(subject.roles || [])] },
  channel,
  utterance: text(utterance).slice(0, 4000),
  goal: text(goal),
  // constraint: { kind: 'deadline' | 'preference' | 'limit' | 'requirement', key, value, hard }
  constraints: constraints.map((item) => ({ hard: false, ...item })),
  // targetEntity: { type: 'student' | 'program' | 'course' | ..., id }
  targetEntities: targetEntities.map((item) => ({ ...item })),
  consentScopes: [...consentScopes],
  createdAt,
})

export const validateIntent = (intent = {}) => {
  const errors = []
  if (intent.schemaVersion !== INTENT_CONTRACT_VERSION) errors.push('unsupported intent version')
  if (!text(intent.id)) errors.push('intent.id is required')
  if (!text(intent.subject?.id)) errors.push('intent.subject.id is required')
  if (!INTERFACE_CHANNELS.includes(intent.channel)) errors.push('intent.channel is not a registered interface channel')
  if (!text(intent.goal)) errors.push('intent.goal is required')
  if (!Array.isArray(intent.constraints)) errors.push('intent.constraints must be an array')
  for (const constraint of intent.constraints || []) {
    if (!isObject(constraint) || !text(constraint.key)) errors.push('every intent constraint needs a key')
  }
  for (const entity of intent.targetEntities || []) {
    if (!text(entity?.type) || !text(entity?.id)) errors.push('every target entity needs a type and id')
  }
  if (!Array.isArray(intent.consentScopes)) errors.push('intent.consentScopes must be an array')
  return errors
}
