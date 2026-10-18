import { createEvent } from '../../../src/contracts/event.js'
import { createPolicy, validatePolicy } from '../../../src/contracts/policy.js'
import { isPolicyActive } from '@highered/policy-engine'
import { replayPolicyChange } from './policy-replay.js'

/**
 * Policy authoring, versioning, and review.
 *
 * A policy change is a reviewed change: draft → simulated against history →
 * submitted → approved by reviewers who are not the author → published with an
 * effective date that is not in the past. Published versions are never edited
 * or removed; a new version closes the previous one's effective window, so any
 * past decision can be explained by the policy that was in force at the time.
 *
 * Two reviewers are required when a change could weaken a control: raising AI
 * autonomy, touching separation of duties, consent, or a deny rule (whether the
 * new version or the one it replaces), retiring a policy with an end date, or
 * any simulation result that shows previously stricter outcomes getting looser.
 * The count is recomputed at submission, when the simulation exists.
 *
 * Every write builds the next state, saves it, and only then replaces the
 * in-memory state, so a failed save leaves memory and disk in agreement.
 */
export const POLICY_AUTHOR_ROLE = 'policy-author'
export const POLICY_REVIEWER_ROLE = 'policy-reviewer'
export const POLICY_REGISTRY_KEY = 'policy-registry-v1'

export class PolicyWorkflowError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'PolicyWorkflowError'
    this.code = code
  }
}

const fail = (code, message) => { throw new PolicyWorkflowError(code, message) }
const clone = (value) => JSON.parse(JSON.stringify(value))
const text = (value) => String(value ?? '').trim()

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/
const validDate = (value) => typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))

const GUARD_KINDS = new Set(['separation_of_duties', 'consent'])
const isGuard = (policy) => Boolean(policy) && (GUARD_KINDS.has(policy.kind) || policy.effect === 'deny')

/**
 * @param {object} policy the new version
 * @param {{ predecessor?: object|null, simulation?: object|null }} context
 */
export const requiredReviewsFor = (policy, { predecessor = null, simulation = null } = {}) => {
  if ((policy.kind === 'autonomy' && policy.effect === 'allow') || isGuard(policy) || isGuard(predecessor)) return 2
  if (policy.effectiveUntil) return 2
  if ((simulation?.summary?.looser || 0) > 0) return 2
  return 1
}

export const createPolicyRegistry = ({ storage, key = POLICY_REGISTRY_KEY, audit = null, now = () => new Date().toISOString(), seed = [] } = {}) => {
  if (!storage) throw new TypeError('createPolicyRegistry needs storage.')

  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return { published: [], drafts: [] }
    let parsed
    try { parsed = JSON.parse(raw) } catch { parsed = null }
    if (!parsed || !Array.isArray(parsed.published) || !Array.isArray(parsed.drafts)) {
      fail('POLICY_STORE_CORRUPT', 'The policy registry is unreadable. Restore it from backup before starting.')
    }
    return parsed
  }
  let state = load()

  /** Run a change against a copy, save it, then adopt it. */
  const transact = (change) => {
    const next = clone(state)
    const result = change(next)
    storage.setItem(key, JSON.stringify(next))
    state = next
    return result
  }

  const emit = (type, actor, policy, payload = {}) => audit?.append({
    event: createEvent({
      type,
      entityRefs: [{ type: 'policy', id: policy.id }],
      actor: { kind: actor.kind === 'system' ? 'system' : 'person', id: actor.id },
      at: now(),
      policyVersions: [{ id: policy.id, version: policy.version }],
      payload,
    }),
  })

  const requireRole = (actor, role, what) => {
    if (!text(actor?.id) || !(actor.roles || []).includes(role)) fail('ROLE_REQUIRED', `Only a ${role} can ${what}.`)
  }
  const draftIn = (s, draftId) => {
    const found = s.drafts.find((item) => item.id === draftId)
    if (!found) fail('DRAFT_NOT_FOUND', `No policy draft ${draftId}.`)
    return found
  }
  const latestPublished = (s, id) => s.published.filter((policy) => policy.id === id).sort((a, b) => b.version - a.version)[0] || null
  const nextVersion = (id) => Math.max(0, ...state.published.filter((policy) => policy.id === id).map((policy) => policy.version),
    ...state.drafts.filter((item) => item.policy.id === id && !['rejected'].includes(item.status)).map((item) => item.policy.version)) + 1
  const recount = (s, record) => requiredReviewsFor(record.policy, { predecessor: latestPublished(s, record.policy.id), simulation: record.simulation })

  const registry = {
    /** Active policies, in the shape the proposal service and decision point take. */
    active: (at = now()) => clone(state.published.filter((policy) => isPolicyActive(policy, at))),
    /** Every published version, oldest first. */
    history: (id = null) => clone(state.published.filter((policy) => !id || policy.id === id)),
    listDrafts: ({ status } = {}) => clone(state.drafts.filter((item) => !status || item.status === status)),
    getDraft: (draftId) => clone(draftIn(state, draftId)),

    /** Load starting policies once; they are recorded as published by the system. */
    seed(policies = seed) {
      if (state.published.length) return false
      for (const policy of policies) {
        const errors = validatePolicy(policy)
        if (errors.length) fail('POLICY_INVALID', errors.join('; '))
        if (!validDate(policy.effectiveFrom) || (policy.effectiveUntil && !validDate(policy.effectiveUntil))) fail('POLICY_DATE_INVALID', `Policy ${policy.id} has an unreadable date.`)
      }
      transact((s) => { for (const policy of policies) s.published.push(clone(policy)) })
      for (const policy of policies) emit('policy.published', { kind: 'system', id: 'policy-registry' }, policy, { seeded: true })
      return true
    },

    draft({ actor, policy, changeNote } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'author a policy change')
      if (!text(changeNote)) fail('CHANGE_NOTE_REQUIRED', 'Say why the policy is changing.')
      const built = createPolicy({ ...policy, version: nextVersion(policy?.id) })
      const errors = validatePolicy(built)
      if (errors.length) fail('POLICY_INVALID', errors.join('; '))
      // An unreadable date compares as NaN and would silently switch a policy (and its predecessor) off.
      if (!validDate(built.effectiveFrom)) fail('POLICY_DATE_INVALID', 'effectiveFrom must be an ISO date or timestamp.')
      if (built.effectiveUntil && (!validDate(built.effectiveUntil) || Date.parse(built.effectiveUntil) <= Date.parse(built.effectiveFrom))) {
        fail('POLICY_DATE_INVALID', 'effectiveUntil must be an ISO date or timestamp after effectiveFrom.')
      }
      const record = {
        id: `draft-${globalThis.crypto.randomUUID()}`,
        policy: built,
        status: 'draft',
        author: { id: actor.id },
        changeNote: text(changeNote),
        createdAt: now(),
        requiredReviews: 1,
        simulation: null,
        reviews: [],
      }
      record.requiredReviews = recount(state, record)
      transact((s) => { s.drafts.push(clone(record)) })
      emit('policy.drafted', actor, built, { draftId: record.id, changeNote: record.changeNote })
      return clone(record)
    },

    /** Replay the draft against recorded proposals and attach the summary. */
    simulate(draftId, { actor, proposals = [] } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'simulate a policy change')
      const current = draftIn(state, draftId)
      if (!['draft', 'in_review'].includes(current.status)) fail('INVALID_STATE', `A ${current.status} draft cannot be simulated.`)
      const result = replayPolicyChange({ history: state.published, candidate: current.policy, proposals })
      const simulation = transact((s) => {
        const record = draftIn(s, draftId)
        record.simulation = { at: now(), summary: result.summary, changed: result.changed.slice(0, 200), truncated: result.changed.length > 200 }
        record.requiredReviews = Math.max(record.requiredReviews, recount(s, record))
        return clone(record.simulation)
      })
      emit('policy.simulated', actor, current.policy, { draftId, ...result.summary })
      return simulation
    },

    submit(draftId, { actor } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'submit a policy change')
      const current = draftIn(state, draftId)
      if (current.status !== 'draft') fail('INVALID_STATE', `A ${current.status} draft cannot be submitted.`)
      if (current.author.id !== actor.id) fail('AUTHOR_ONLY', 'Only the author submits a draft for review.')
      if (!current.simulation) fail('SIMULATION_REQUIRED', 'Simulate the change against history before asking for review.')
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        next.status = 'in_review'
        next.requiredReviews = Math.max(next.requiredReviews, recount(s, next))
        return clone(next)
      })
      emit('policy.submitted', actor, record.policy, { draftId, requiredReviews: record.requiredReviews })
      return record
    },

    review(draftId, { actor, decision, rationale } = {}) {
      requireRole(actor, POLICY_REVIEWER_ROLE, 'review a policy change')
      const current = draftIn(state, draftId)
      if (current.status !== 'in_review') fail('INVALID_STATE', `A ${current.status} draft is not open for review.`)
      if (current.author.id === actor.id) fail('SEPARATION_OF_DUTIES', 'The author cannot review their own change.')
      if (current.reviews.some((review) => review.actorId === actor.id)) fail('ALREADY_REVIEWED', 'You have already reviewed this change.')
      if (!['approve', 'reject'].includes(decision)) fail('DECISION_INVALID', 'Decide approve or reject.')
      if (!text(rationale)) fail('RATIONALE_REQUIRED', 'Record a rationale for the review.')
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        next.reviews.push({ actorId: actor.id, decision, rationale: text(rationale), at: now() })
        if (decision === 'reject') next.status = 'rejected'
        else if (next.reviews.filter((review) => review.decision === 'approve').length >= next.requiredReviews) next.status = 'approved'
        return clone(next)
      })
      emit('policy.reviewed', actor, record.policy, { draftId, decision, status: record.status })
      return record
    },

    publish(draftId, { actor } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'publish a policy change')
      const current = draftIn(state, draftId)
      if (current.status !== 'approved') fail('NOT_APPROVED', `A ${current.status} draft cannot be published.`)
      const { policy } = current
      // Rewriting the past would change what earlier decisions mean; effective dating is how rules change.
      if (Date.parse(policy.effectiveFrom) < Date.parse(now())) fail('BACKDATING_NOT_ALLOWED', 'A policy cannot take effect in the past.')
      if (state.published.some((item) => item.id === policy.id && item.version >= policy.version)) fail('VERSION_CONFLICT', 'A newer version was published since this draft; draft again.')
      transact((s) => {
        for (const previous of s.published) {
          if (previous.id === policy.id && (!previous.effectiveUntil || Date.parse(previous.effectiveUntil) > Date.parse(policy.effectiveFrom))) previous.effectiveUntil = policy.effectiveFrom
        }
        s.published.push(clone(policy))
        const record = draftIn(s, draftId)
        record.status = 'published'
        record.publishedAt = now()
      })
      emit('policy.published', actor, policy, { draftId, effectiveFrom: policy.effectiveFrom })
      return clone(policy)
    },

    reload() { state = load() },
  }
  return registry
}
