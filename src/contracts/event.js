/**
 * Immutable institutional fact.
 *
 * Events carry the intent or proposal that caused them and the policy versions
 * in force, so projections and audit can reconstruct why something happened.
 * This defines the envelope only; storage and subscription live elsewhere.
 */
export const EVENT_CONTRACT_VERSION = '2026-10-17.event.v1'

const text = (value) => String(value ?? '').trim()
const newId = () => `event-${globalThis.crypto.randomUUID()}`

export const createEvent = ({
  id = newId(),
  type,
  entityRefs = [],
  actor = {},
  at = new Date().toISOString(),
  causedBy = null,
  policyVersions = [],
  payload = {},
} = {}) => Object.freeze({
  schemaVersion: EVENT_CONTRACT_VERSION,
  id,
  type,
  // entityRef: { type, id }, for example { type: 'student', id: 'stu-1' }
  entityRefs: Object.freeze(entityRefs.map((ref) => Object.freeze({ ...ref }))),
  // actor.kind: 'person' | 'agent' | 'system'
  actor: Object.freeze({ kind: actor.kind || 'system', id: text(actor.id) }),
  at,
  // causedBy: { intentId?, proposalId?, eventId? }
  causedBy: causedBy ? Object.freeze({ ...causedBy }) : null,
  policyVersions: Object.freeze(policyVersions.map((item) => Object.freeze({ ...item }))),
  payload: Object.freeze(JSON.parse(JSON.stringify(payload))),
})

export const validateEvent = (event = {}) => {
  const errors = []
  if (event.schemaVersion !== EVENT_CONTRACT_VERSION) errors.push('unsupported event version')
  if (!text(event.id)) errors.push('event.id is required')
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(text(event.type))) errors.push('event.type must be dotted lower_snake, for example proposal.approved')
  if (!['person', 'agent', 'system'].includes(event.actor?.kind)) errors.push('event.actor.kind is invalid')
  if (event.actor?.kind !== 'system' && !text(event.actor?.id)) errors.push('event.actor.id is required for person and agent actors')
  if (!event.at || Number.isNaN(Date.parse(event.at))) errors.push('event.at must be an ISO timestamp')
  if (!Array.isArray(event.entityRefs)) errors.push('event.entityRefs must be an array')
  for (const ref of event.entityRefs || []) {
    if (!text(ref?.type) || !text(ref?.id)) errors.push('every entity ref needs a type and id')
  }
  return errors
}
