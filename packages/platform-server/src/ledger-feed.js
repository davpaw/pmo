import { HEALTH_CONSENT_SCOPE } from '../../../src/contracts/student-health.js'
import { viewersOf } from './access-scope.js'
import { hasRole } from './auth.js'

/**
 * What the audit and event feeds show an auditor or an administrator (step 3.5.4).
 *
 * The ledger is evidence, so it is never edited; what a reader is shown is a projection of it. Two things are projected away:
 *
 *   - an entry about a protected workspace (health, support, records, aid, housing, safety) is reduced to a stub unless the
 *     reader holds one of that workspace's own roles, the same rule that keeps the proposals themselves from administrators
 *     and auditors; the stub keeps what the chain needs and what a count needs, and nothing about whom or what;
 *   - free text that entries written before this step still hold (a rationale, an error message, an outcome, an access
 *     reason) is left out; the text a reader may see is reached through the free-text route, which checks who is asking.
 */

const LEGACY_TEXT_KEYS = Object.freeze({ proposal: ['rationale', 'message', 'outcome'], 'access.cross_subject': ['reason'] })

/** The names of payload keys that older entries used for personal free text, for this event type. */
const legacyKeys = (type) => (type === 'access.cross_subject' ? LEGACY_TEXT_KEYS['access.cross_subject']
  : String(type).startsWith('proposal.') ? LEGACY_TEXT_KEYS.proposal : [])

/** The event without free text an older entry still carries; `textWithheld` says it was left out. */
export const withoutLegacyText = (event) => {
  const keys = legacyKeys(event?.type).filter((key) => Object.hasOwn(event.payload || {}, key))
  if (!keys.length) return event
  return { ...event, payload: Object.fromEntries(Object.entries(event.payload).filter(([key]) => !keys.includes(key))), textWithheld: true }
}

/**
 * Protected workspaces an event concerns: through a proposal it names, a work unit, or a workspace in its payload.
 * @param {object} event
 * @param {{ proposalWorkspaces: (id: string) => string[], workspaceOfUnit: (id: string) => string | undefined }} lookups
 */
export const protectedWorkspacesOfEvent = (event, { proposalWorkspaces, workspaceOfUnit, viewersOf: lookup = viewersOf }) => {
  const found = new Set()
  const add = (workspaceId) => { if (typeof workspaceId === 'string' && lookup(workspaceId)) found.add(workspaceId) }
  const payload = event?.payload || {}
  // Health consent identifies a protected relationship even before a record is opened.
  if (['consent.granted', 'consent.withdrawn'].includes(event?.type) && Array.isArray(payload.scopes) && payload.scopes.includes(HEALTH_CONSENT_SCOPE)) add('student-health')
  for (const ref of event?.entityRefs || []) if (ref.type === 'proposal') proposalWorkspaces(ref.id).forEach(add)
  for (const id of [payload.workUnitId, ...(Array.isArray(payload.workUnitIds) ? payload.workUnitIds : [])]) add(workspaceOfUnit(id))
  for (const workspaceId of [payload.workspaceId, ...(Array.isArray(payload.workspaceIds) ? payload.workspaceIds : [])]) add(workspaceId)
  return [...found]
}

/** May this reader see an entry that concerns these workspaces? Only by holding a role of every one of them. */
export const mayView = (actor, workspaces, lookup = viewersOf) => workspaces.every((workspaceId) => hasRole(actor, ...(lookup(workspaceId) || [])))

const stubOf = (event) => ({ id: event.id, type: event.type, at: event.at })

/** An audit entry as the reader may see it: whole, without legacy free text, or a stub that still lets the chain be counted. */
export const projectAuditEntry = (entry, { actor, workspaces, viewersOf: lookup }) => {
  if (!mayView(actor, workspaces, lookup)) {
    const { seq, prevHash, hash, mac } = entry
    return { seq, prevHash, hash, ...(mac === undefined ? {} : { mac }), restricted: true, event: stubOf(entry.event) }
  }
  const event = withoutLegacyText(entry.event)
  return event === entry.event ? entry : { ...entry, event, projected: true }
}

/** A feed event as the reader may see it. */
export const projectFeedEvent = (event, { actor, workspaces, viewersOf: lookup }) => (mayView(actor, workspaces, lookup) ? withoutLegacyText(event) : { ...stubOf(event), restricted: true })

/** How many hidden entries concern each protected workspace, for the reader to know the feed is not the whole picture. */
export const countHidden = (items) => {
  const counts = {}
  for (const { workspaces, hidden } of items) if (hidden) for (const workspaceId of workspaces) counts[workspaceId] = (counts[workspaceId] || 0) + 1
  return counts
}
