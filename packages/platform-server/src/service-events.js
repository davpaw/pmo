import { createHash } from 'node:crypto'
import { canonicalJson } from '@highered/demo-state'
import { createEvent, validateEvent } from '../../../src/contracts/event.js'

// Only these owner outcomes can call these helpers. Request records are deliberately absent.
export const SERVICE_EVENT_DECISIONS = Object.freeze({
  'case-routing': { owner: 'student-support', workspace: 'support', helper: 'recordCaseRouting', type: 'support.case_routed' },
  'case-consent': { owner: 'student-support', workspace: 'support', helper: 'recordConsentEvent', type: 'support.consent_recorded' },
  'card-advance': { owner: 'student-id', workspace: 'student-id', helper: 'recordCardAdvance', type: 'identity.card_advanced' },
  'role-changes': { owner: 'people', workspace: 'people', helper: 'recordRoleChanges', type: 'people.role_assignment_changed' },
  'access-certified': { owner: 'people', workspace: 'people', helper: 'recordAccessCertification', type: 'people.access_review_certified', additionalTypes: ['people.role_assignment_changed'] },
  'roommates-matched': { owner: 'dorms', workspace: 'dorms', helper: 'recordRoommatesMatched', type: 'housing.roommates_matched' },
  'maintenance-scheduled': { owner: 'dorms', workspace: 'dorms', helper: 'recordMaintenanceScheduled', type: 'housing.maintenance_scheduled' },
  'fine-paid': { owner: 'parking', workspace: 'parking', helper: 'recordFinePaid', type: 'parking.fine_paid' },
  'disclosure-decided': { owner: 'safety', workspace: 'safety', helper: 'recordDisclosureDecided', type: 'safety.disclosure_decided' },
  'content-decided': { owner: 'campus-life', workspace: 'campus-life', helper: 'recordContentDecided', type: 'campus_life.content_decided' },
})

const fail = (code) => { throw Object.assign(new Error(code), { code }) }
const plain = (value) => value && typeof value === 'object' && !Array.isArray(value)

/**
 * Trusted server seam, not an HTTP write route. Readers must re-read successful decisions from the owning persistent
 * store; callers supply only owner and id, never an answer, payload or "persisted" flag. Missing readers stay disconnected.
 * The owner alone decides and writes its tables. This adapter merely records the outcome it can prove was stored.
 */
export const createServiceEventDispatcher = ({ audit, readEntries = () => audit.entries(), readers = {}, helpers = {}, failed = () => false, withLock = (_key, run) => run() }) => {
  if (!audit?.append || !audit?.verifyStored) throw new TypeError('Service events need the durable platform audit log.')
  return Object.freeze({
    record(owner, decisionId) {
      if (typeof owner !== 'string' || typeof decisionId !== 'string' || !decisionId || decisionId.length > 200) fail('OWNER_DECISION_INVALID')
      const reader = Object.hasOwn(readers, owner) ? readers[owner] : null
      if (typeof reader !== 'function') fail('OWNER_DECISION_UNAVAILABLE')
      // A synchronous owning read-back is required, like the platform stores. A Promise is not proof of a stored answer.
      const held = reader(decisionId)
      if (typeof held?.then === 'function') fail('OWNER_DECISION_INVALID')
      const decision = held && structuredClone(held)
      const spec = decision && Object.hasOwn(SERVICE_EVENT_DECISIONS, decision.kind) ? SERVICE_EVENT_DECISIONS[decision.kind] : null
      if (!spec || spec.owner !== owner || decision.id !== decisionId || decision.status !== 'succeeded' || decision.result?.ok !== true) fail('OWNER_DECISION_NOT_SUCCEEDED')
      if (decision.actor?.kind !== 'person' || typeof decision.actor.id !== 'string' || !decision.actor.id.trim() || !Number.isFinite(Date.parse(decision.at))) fail('OWNER_DECISION_INVALID')
      if (!plain(decision.causedBy) || !Object.entries(decision.causedBy).some(([key, value]) => ['proposalId', 'eventId', 'intentId'].includes(key) && typeof value === 'string' && value)) fail('OWNER_DECISION_CAUSE_REQUIRED')
      if (!Array.isArray(decision.policyVersions) || !decision.policyVersions.length || decision.policyVersions.some((item) => !(item?.id || item?.policyId) || !Number.isInteger(item.version) || item.version < 1)) fail('OWNER_DECISION_POLICY_INVALID')
      const callback = Object.hasOwn(helpers, spec.helper) ? helpers[spec.helper] : null
      if (typeof callback !== 'function') fail('OWNER_EVENT_HELPER_UNAVAILABLE')
      const helper = (...args) => {
        const result = callback(...args)
        if (typeof result?.then === 'function') fail('OWNER_EVENT_INVALID')
        return result
      }
      const ownerDecisionDigest = createHash('sha256').update(canonicalJson(decision)).digest('hex')
      const pending = []
      const sink = { append({ event }) {
        if (![spec.type, ...(spec.additionalTypes || [])].includes(event?.type) || validateEvent(event).length) fail('OWNER_EVENT_INVALID')
        const digest = createHash('sha256').update(canonicalJson([owner, decisionId, event.id])).digest('hex')
        const next = createEvent({ ...event, id: `event-owner-${digest}`, actor: decision.actor, at: decision.at,
          causedBy: decision.causedBy, policyVersions: decision.policyVersions,
          payload: { ...event.payload, workspaceId: spec.workspace, ownerDecisionId: decisionId, ownerDecisionDigest },
        })
        if (validateEvent(next).length) fail('OWNER_EVENT_INVALID')
        const duplicate = pending.find((item) => item.id === next.id)
        if (duplicate && canonicalJson(duplicate) !== canonicalJson(next)) fail('OWNER_EVENT_CONFLICT')
        if (!duplicate) pending.push(next)
      } }
      const result = decision.result
      if (decision.kind === 'case-routing') {
        // Restrict the helper to this decided case; never emit every currently routable case on a read or consent change.
        const answer = result.answer
        if (!answer?.handoff || !result.studentId || !answer.caseId) fail('OWNER_EVENT_INVALID')
        helper({ asOf: decision.at, tables: { supportCases: [{ id: answer.caseId, studentId: result.studentId, status: 'open' }] }, routeFor: () => answer }, sink, { at: decision.at })
      } else if (decision.kind === 'maintenance-scheduled') helper(sink, result.request, { by: decision.actor.id, at: decision.at })
      else if (decision.kind === 'roommates-matched') helper(sink, { ...result.match, by: decision.actor.id, at: decision.at })
      else if (decision.kind === 'fine-paid') helper(sink, { posting: result.posting, studentId: result.studentId, by: decision.actor.id })
      else if (decision.kind === 'content-decided') helper(sink, { outcome: result.outcome, by: decision.actor.id, at: decision.at })
      else helper(sink, result.record ?? result.event ?? result.changes ?? result.request)
      if (!pending.length) fail('OWNER_EVENT_INVALID')
      // All helpers finish and validate before any append. Partial multi-event writes can be retried with the same ids.
      return withLock('service-events-v1', () => {
        if (failed() || !audit.verifyStored().valid || audit.verifyStored().head !== audit.head()) fail('OWNER_AUDIT_UNAVAILABLE')
        const entries = readEntries()
        if (entries.some(({ event }) => event.type === spec.type && event.payload?.workspaceId === spec.workspace && event.payload?.ownerDecisionId === decisionId && event.payload.ownerDecisionDigest !== ownerDecisionDigest)) fail('OWNER_EVENT_CONFLICT')
        const existing = new Map(entries.map((entry) => [entry.event.id, entry]))
        for (const event of pending) {
          const entry = existing.get(event.id)
          if (entry && canonicalJson(entry.event) !== canonicalJson(event)) fail('OWNER_EVENT_CONFLICT')
        }
        let appended = 0
        for (const event of pending) {
          if (existing.has(event.id)) continue
          const entry = audit.append({ event })
          if (failed() || !audit.verifyStored().valid || audit.verifyStored().head !== audit.head()) fail('OWNER_AUDIT_UNAVAILABLE')
          existing.set(event.id, entry)
          appended += 1
        }
        return { appended, events: pending.length }
      })
    },
  })
}