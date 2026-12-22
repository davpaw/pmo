import { createEvent } from '../../../src/contracts/event.js'
import { GW_MCP_WORK_UNIT_REGISTRY } from '../../../src/contracts/gw-mcp-work-units.js'
import { POLICY_AUTHORITIES, createPolicy, validatePolicy } from '../../../src/contracts/policy.js'
import { isPolicyActive, policyDisplayState, policyGovernanceErrors, policyRelationshipCycles, POLICY_ANALYSIS_VERSION } from '@highered/policy-engine'
import { createHash } from 'node:crypto'
import { checkInvariants, requalificationReport } from './policy-assurance.js'
import { replayPolicyChange } from './policy-replay.js'
import { simulatePolicySet, POLICY_REPORT_VERSION } from './policy-simulation.js'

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
 * Simulation also runs the invariant suite over generated combinations of
 * facts, consent, and approvals, and a requalification report of what depends
 * on the policy. A change that breaks an invariant cannot be submitted or
 * published. Policies carry an authority and, for guards, an objective; a
 * change may not move a policy to a weaker authority.
 *
 * Revision is proposal-only. An automated actor may propose a change; it
 * waits as `proposed` until a person adopts it, then takes the same path with
 * two reviewers. Automated actors cannot simulate, submit, review, or publish.
 *
 * Every write builds the next state, saves it, and only then replaces the
 * in-memory state, so a failed save leaves memory and disk in agreement.
 */
export const POLICY_AUTHOR_ROLE = 'policy-author'
export const POLICY_REVIEWER_ROLE = 'policy-reviewer'
export const POLICY_REGISTRY_KEY = 'policy-registry-v1'
/** A review is expected within this many days of submission. It is a target that is shown and flagged when passed, never an enforced deadline. */
export const REVIEW_DUE_DAYS = 5
const reviewDueFrom = (submittedAt) => Number.isFinite(Date.parse(submittedAt)) ? new Date(Date.parse(submittedAt) + REVIEW_DUE_DAYS * 86400000).toISOString() : null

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
const validDate = (value) => typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10)

const canonical = (value) => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value
export const policyContentHash = (value) => createHash('sha256').update(JSON.stringify(canonical(value)) ?? 'null').digest('hex')

const GUARD_KINDS = new Set(['separation_of_duties', 'consent'])
const isGuard = (policy) => Boolean(policy) && (GUARD_KINDS.has(policy.kind) || policy.effect === 'deny')
const AUTOMATED_KINDS = new Set(['system', 'agent', 'service'])
const isAutomated = (actor) => AUTOMATED_KINDS.has(actor?.kind)
const authorityOf = (policy) => policy?.authority || 'institution'
const authorityRank = (policy) => POLICY_AUTHORITIES.indexOf(authorityOf(policy))

/**
 * @param {object} policy the new version
 * @param {{ predecessor?: object|null, simulation?: object|null, automated?: boolean }} context
 */
export const FLIPPED_CASE_LIMIT = 20
export const RUN_HISTORY_LIMIT = 50
// Why a case flipped, as a code the lab words in the caller's language. Never free text from a case.
const flipReason = (change) => change.dimensions.executableChanged && change.before.outcome === change.after.outcome ? 'executable'
  : change.before.outcome !== change.after.outcome ? 'outcome' : change.dimensions.consentChanged ? 'consent' : change.dimensions.approvalsChanged ? 'approval' : 'other'
/**
 * Before and after counts by outcome and a bounded, minimised list of flipped cases.
 * A case is shown by its position in this run, its work units, the direction, the reason code and
 * the outcome, consent scopes and reviewer roles before and after. No proposal id, subject, actor
 * or fact value leaves the server, so a caller learns nothing beyond the rule's effect.
 */
export const comparisonOf = (result) => ({
  before: { ...(result.outcomes?.before || {}) },
  after: { ...(result.outcomes?.after || {}) },
  flipped: (result.changed || []).slice(0, FLIPPED_CASE_LIMIT).map((change, index) => ({
    caseRef: index + 1,
    workUnitIds: [...new Set(change.workUnitIds || [])].slice(0, 5),
    direction: change.direction,
    reason: flipReason(change),
    before: { outcome: change.before.outcome, consentScopes: change.before.consentScopes, approverRoles: change.before.approverRoles },
    after: { outcome: change.after.outcome, consentScopes: change.after.consentScopes, approverRoles: change.after.approverRoles },
  })),
  flippedTotal: (result.changed || []).length,
  flippedLimit: FLIPPED_CASE_LIMIT,
})

export const requiredReviewsFor = (policy, { predecessor = null, simulation = null, automated = false } = {}) => {
  if ((policy.kind === 'autonomy' && policy.effect === 'allow') || isGuard(policy) || isGuard(predecessor)) return 2
  if (authorityOf(policy) === 'statute' || authorityOf(predecessor) === 'statute') return 2
  if (automated) return 2
  if (policy.effectiveUntil) return 2
  if (policy.metadata?.exception || policy.metadata?.relationship?.mode === 'override') return 2
  if ((simulation?.summary?.looser || 0) + (simulation?.summary?.mixed || 0) > 0) return 2
  return 1
}

const DISCARDABLE = ['draft', 'rejected']
const OPEN_STATUSES = ['proposed', 'draft', 'in_review', 'approved']

export const createPolicyRegistry = ({
  storage, key = POLICY_REGISTRY_KEY, audit = null, now = () => new Date().toISOString(), seed = [],
  workUnits = GW_MCP_WORK_UNIT_REGISTRY,
  /** Things outside the policy set that declare what they depend on; an array or a function returning one. */
  artifacts = [],
  authorizePolicy = () => {},
  scopeRevision = () => null,
  scenarioRevision = () => null,
  scopeForPolicy = () => ({}),
  reviewerAuthorized = () => true,
  readablePolicy = () => true,
  validateSimulationScopes = () => {},
  simulationCatalog = () => ({ scopes: [{}], requirements: [], organizationSnapshot: [] }),
} = {}) => {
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
      actor: { kind: ['system', 'agent'].includes(actor.kind) ? actor.kind : 'person', id: actor.id },
      at: now(),
      policyVersions: [{ id: policy.id, version: policy.version }],
      payload,
    }),
  })

  const requireRole = (actor, role, what) => {
    if (!text(actor?.id) || !(actor.roles || []).includes(role)) fail('ROLE_REQUIRED', `Only a ${role} can ${what}.`)
    if (isAutomated(actor)) fail('HUMAN_REQUIRED', `A person must ${what}; automated actors can only propose a revision.`)
  }
  const draftIn = (s, draftId) => {
    const found = s.drafts.find((item) => item.id === draftId)
    if (!found) fail('DRAFT_NOT_FOUND', `No policy draft ${draftId}.`)
    return found
  }
  const latestPublished = (s, id) => s.published.filter((policy) => policy.id === id).sort((a, b) => b.version - a.version)[0] || null
  const nextVersion = (id) => Math.max(0, ...state.published.filter((policy) => policy.id === id).map((policy) => policy.version),
    ...state.drafts.filter((item) => item.policy.id === id && !['rejected', 'discarded'].includes(item.status)).map((item) => item.policy.version)) + 1
  const recount = (s, record) => requiredReviewsFor(record.policy, {
    predecessor: latestPublished(s, record.policy.id), simulation: record.simulation, automated: record.origin?.kind === 'automated',
  })

  /** Policies in force on the day the candidate would start, before it. */
  const inForceAt = (s, policy) => s.published.filter((item) => isPolicyActive(item, policy.effectiveFrom))
  const invariantsFor = (s, policy) => checkInvariants({ baseline: inForceAt(s, policy), candidate: policy, workUnits, policyScope: scopeForPolicy(policy) })
  const bindingFor = (record) => ({ candidate: policyContentHash(record.policy), baseline: policyContentHash(state.published), scope: policyContentHash(scopeRevision()), scenarios: scenarioRevision(record.id), registry: policyContentHash(workUnits), temporal: policyContentHash([...state.published,record.policy].map(policy=>[policy.id,policy.version,Date.parse(now())<Date.parse(policy.effectiveFrom)?'scheduled':policy.effectiveUntil&&Date.parse(now())>=Date.parse(policy.effectiveUntil)?'expired':'active'])), revision: record.revision || 1, reportVersion: POLICY_REPORT_VERSION, evaluatorVersion: POLICY_ANALYSIS_VERSION })
  const fresh = (record) => Boolean(record.simulation?.binding) && policyContentHash(record.simulation.binding) === policyContentHash(bindingFor(record))
  const requireFresh = (record) => { if (!fresh(record)) fail('ASSURANCE_STALE', 'The candidate, policy baseline or scope/source mappings changed. Simulate again and obtain fresh independent reviews.') }
  const view = (record) => {
    const published = record.status === 'published'
    const policy = published ? state.published.find((p) => p.id === record.policy.id && p.version === record.policy.version) || record.policy : record.policy
    const superseded = published && state.published.some((p) => p.id === policy.id && p.version > policy.version && Date.parse(p.effectiveFrom) <= Date.parse(now()))
    // The latest recorded event on the draft, so a list can show how long a draft has been waiting.
    const updatedAt = [record.createdAt, record.submittedAt, record.origin?.adoptedAt, record.simulation?.at, ...(record.revisions || []).map((entry) => entry.at), ...(record.reviews || []).map((entry) => entry.at)].filter((at) => Number.isFinite(Date.parse(at))).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) || record.createdAt
    // Overdue is read against the server clock each time; it is never stored, so it cannot go stale. Only a draft waiting for review can be overdue.
    const overdue = record.status === 'in_review' && Number.isFinite(Date.parse(record.dueAt)) && Date.parse(now()) > Date.parse(record.dueAt)
    return { ...clone(record), updatedAt, overdue, revision:record.revision||1, assuranceStale: !published && Boolean(record.simulation) && !fresh(record), displayState: superseded ? 'superseded' : published ? policyDisplayState(policy, now()) : record.simulation && !fresh(record) ? 'needs-simulation' : record.status }
  }
  const refuseBrokenInvariants = (report) => {
    if (!report.blocking) return
    const broken = report.results.filter((item) => (item.blocks === 'always' ? item.violations : item.regressions) > 0).map((item) => item.id)
    fail('INVARIANT_VIOLATION', `This change breaks ${broken.join(', ')}. See the invariant report on the draft.`)
  }

  /** Validate and build a draft record; shared by an author's draft and an automated proposal. */
  const preparePolicy = (actor, policy, version = nextVersion(policy?.id)) => {
    const built = createPolicy({ ...policy, version })
    const errors = validatePolicy(built)
    if (errors.length) fail('POLICY_INVALID', errors.join('; '))
    // An unreadable date compares as NaN and would silently switch a policy (and its predecessor) off.
    if (!validDate(built.effectiveFrom)) fail('POLICY_DATE_INVALID', 'effectiveFrom must be an ISO date or timestamp.')
    if (built.effectiveUntil && (!validDate(built.effectiveUntil) || Date.parse(built.effectiveUntil) <= Date.parse(built.effectiveFrom))) {
      fail('POLICY_DATE_INVALID', 'effectiveUntil must be an ISO date or timestamp after effectiveFrom.')
    }
    if (isGuard(built)) {
      if (!text(built.objective)) fail('OBJECTIVE_REQUIRED', 'A guard policy must state the harm it prevents or the purpose it serves.')
      if (built.authority === 'practice') fail('AUTHORITY_TOO_WEAK', 'A guard policy needs at least unit-level authority; custom alone is not enough.')
    }
    const predecessor = latestPublished(state, built.id)
    if (predecessor) authorizePolicy(actor, predecessor, 'write')
    if (predecessor && authorityRank(built) > authorityRank(predecessor)) {
      fail('AUTHORITY_DOWNGRADE', `This would move ${built.id} from ${authorityOf(predecessor)} to ${authorityOf(built)} authority.`)
    }
    authorizePolicy(actor, built, 'write')
    const parent = built.metadata?.relationship?.parentPolicyId ? latestPublished(state, built.metadata.relationship.parentPolicyId) : null
    const governance = policyGovernanceErrors(built, parent)
    if (policyRelationshipCycles([...state.published.filter((p) => p.id !== built.id), built]).length) governance.push('Policy parent relationships must not form a cycle.')
    if (governance.length) fail('POLICY_INVALID', governance.join('; '))
    return built
  }
  const build = (actor, policy, changeNote, extra = {}, scopeActor = actor) => {
    if (!text(changeNote)) fail('CHANGE_NOTE_REQUIRED', 'Say why the policy is changing.')
    const built = preparePolicy(scopeActor, policy)
    const record = {
      id: `draft-${globalThis.crypto.randomUUID()}`,
      policy: built,
      status: 'draft',
      author: { id: actor.id },
      changeNote: text(changeNote),
      createdAt: now(),
      revision: 1,
      requiredReviews: 1,
      simulation: null,
      reviews: [],
      ...extra,
    }
    record.requiredReviews = recount(state, record)
    transact((s) => { s.drafts.push(clone(record)) })
    return record
  }

  const registry = {
    /** Active policies, in the shape the proposal service and decision point take. */
    active: (at = now()) => clone(state.published.filter((policy) => isPolicyActive(policy, at))),
    /** Every published version, oldest first. */
    history: (id = null) => clone(state.published.filter((policy) => !id || policy.id === id)),
    listDrafts: ({ status } = {}) => state.drafts.filter((item) => !status || item.status === status).map(view),
    getDraft: (draftId) => view(draftIn(state, draftId)),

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

    /** Trusted startup migration: new policy ids only; published history is never replaced. */
    seedMissing(policies) {
      const missing = policies.filter((item) => !state.published.some((prior) => prior.id === item.id))
      if (!missing.length) return false
      if (new Set(missing.map((item) => item.id)).size !== missing.length) fail('POLICY_INVALID', 'Duplicate seed policy ids.')
      for (const item of missing) {
        const errors = validatePolicy(item)
        if (errors.length) fail('POLICY_INVALID', errors.join('; '))
        if (!validDate(item.effectiveFrom) || (item.effectiveUntil && !validDate(item.effectiveUntil))) fail('POLICY_DATE_INVALID', 'Seed policy has an unreadable date.')
      }
      transact((s) => { s.published.push(...clone(missing)) })
      for (const item of missing) emit('policy.published', { kind: 'system', id: 'policy-registry' }, item, { seeded: true, migration: true })
      return true
    },

    draft({ actor, policy, changeNote, fromFinding } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'author a policy change')
      // A draft started from a confirmed finding keeps the link back to it (8.20.16).
      const record = build(actor, policy, changeNote, fromFinding ? { fromFinding: { id: text(fromFinding.id), draftId: text(fromFinding.draftId) } } : {})
      emit('policy.drafted', actor, record.policy, { draftId: record.id, changeNote: record.changeNote, ...(fromFinding ? { findingId: text(fromFinding.id) } : {}) })
      return clone(record)
    },

    /**
     * An automated actor (a learning loop, an agent, a monitor) suggests a revision. It is held as
     * `proposed` and does nothing until a person adopts it; nothing learned is ever promoted on its own.
     */
    propose({ actor, policy, changeNote, basis, onBehalfOf, assistant } = {}) {
      if (!text(actor?.id) || !isAutomated(actor)) fail('AUTOMATED_ACTOR_REQUIRED', 'People draft a change; propose is for automated actors.')
      // An assistant asked by a person (8.20.17) proposes within that person's own write scope, so it can never reach a policy they could not draft.
      if (onBehalfOf) requireRole(onBehalfOf, POLICY_AUTHOR_ROLE, 'ask the assistant for a policy change')
      const record = build(actor, policy, changeNote, { status: 'proposed', origin: { kind: 'automated', actorId: actor.id, basis: text(basis) }, ...(onBehalfOf && assistant ? { assistant: { ...clone(assistant), requestedBy: onBehalfOf.id } } : {}) }, onBehalfOf || actor)
      emit('policy.proposed', actor, record.policy, { draftId: record.id, changeNote: record.changeNote, ...(onBehalfOf ? { requestedBy: onBehalfOf.id } : {}) })
      return clone(record)
    },

    /** A policy author takes ownership of a proposed revision. They become its author, so they cannot review it. */
    adopt(draftId, { actor } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'adopt a proposed revision')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'write')
      if (current.status !== 'proposed') fail('INVALID_STATE', `A ${current.status} draft is not a proposal awaiting adoption.`)
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        next.status = 'draft'
        next.author = { id: actor.id }
        next.origin = { ...next.origin, adoptedBy: actor.id, adoptedAt: now() }
        return clone(next)
      })
      emit('policy.adopted', actor, record.policy, { draftId, proposedBy: record.origin.actorId })
      return record
    },

    /**
     * The author sets their own unfinished draft aside (8.20.19). It is marked discarded and kept: reviews, simulation and history stay on the
     * record. A draft in review cannot be discarded until it is returned; an approved or published one is not unfinished.
     */
    discard(draftId, { actor, reason } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'discard a policy draft')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'write')
      if (current.author.id !== actor.id) fail('AUTHOR_ONLY', 'Only the author discards this draft.')
      if (current.status === 'in_review') fail('IN_REVIEW', 'A draft in review cannot be discarded until a reviewer returns it to you.')
      if (!DISCARDABLE.includes(current.status)) fail('INVALID_STATE', `A ${current.status} draft cannot be discarded.`)
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        next.discard = { from: next.status, by: actor.id, at: now(), ...(text(reason) ? { reason: text(reason).slice(0, 500) } : {}) }
        next.status = 'discarded'
        return clone(next)
      })
      emit('policy.draft_discarded', actor, record.policy, { draftId, from: record.discard.from })
      return view(record)
    },

    /**
     * A new draft from an existing one (8.20.19): the same policy and proposed value, with a new id, a fresh state, no reviews, no simulation and
     * no report. It does not carry a finding link or the assistant's request. An automated origin is kept, so the second-reviewer rule still holds.
     */
    duplicate(draftId, { actor, changeNote } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'duplicate a policy draft')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'write')
      if (current.status === 'proposed') fail('INVALID_STATE', 'Take the proposal before you duplicate it.')
      if (current.author.id !== actor.id) fail('AUTHOR_ONLY', 'Only the author duplicates this draft.')
      const open = state.drafts.find((item) => item.policy.id === current.policy.id && OPEN_STATUSES.includes(item.status))
      if (open) fail('DRAFT_EXISTS', `Policy ${current.policy.id} already has an open draft. Finish it, or discard it, first.`)
      const origin = current.origin?.kind === 'automated' ? { origin: { kind: 'automated', actorId: current.origin.actorId, basis: current.origin.basis } } : {}
      const record = build(actor, current.policy, text(changeNote) || current.changeNote, { duplicatedFrom: { id: current.id }, ...origin })
      emit('policy.draft_duplicated', actor, record.policy, { draftId: record.id, duplicatedFrom: current.id })
      return view(record)
    },

    /** Editing retracts all previous assurance and approvals on the same draft id. */
    revise(draftId, { actor, policy, changeNote, expectedRevision } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'revise a policy change')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'write')
      if (current.author.id !== actor.id) fail('AUTHOR_ONLY', 'Only the author revises this draft.')
      if (!['draft', 'in_review', 'approved'].includes(current.status)) fail('INVALID_STATE', 'Only an unpublished, non-rejected draft can be revised.')
      if (expectedRevision !== (current.revision || 1)) fail('REVISION_CONFLICT', 'The draft changed; reload it before revising.')
      if (policy?.id !== current.policy.id || !text(changeNote)) fail('POLICY_INVALID', 'Retain the policy id and record the reason for revision.')
      const built = preparePolicy(actor, policy, current.policy.version)
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        next.revisions ||= []; next.revisions.push({ revision: next.revision || 1, policy: clone(next.policy), authorId: actor.id, at: now() })
        next.policy = built; next.revision = (next.revision || 1) + 1; next.changeNote = text(changeNote)
        next.simulation = null; next.reviews = []; next.status = 'draft'; next.requiredReviews = recount(s, next)
        return clone(next)
      })
      emit('policy.revised', actor, built, { draftId, revision: record.revision })
      return record
    },

    /** A rollback is a new reviewed successor, never restoration of a past effective window. */
    rollback(policyId, { actor, version, effectiveFrom, effectiveUntil = null, changeNote } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'propose a policy rollback')
      const previous = state.published.find((p) => p.id === policyId && p.version === version)
      if (!previous) fail('POLICY_INVALID', 'The requested historical version does not exist.')
      const candidate = { ...clone(previous), effectiveFrom, effectiveUntil }
      if (candidate.metadata?.exception) Object.assign(candidate.metadata.exception, { startsAt: effectiveFrom, expiresAt: effectiveUntil })
      const record = build(actor, candidate, changeNote, { rollbackOf: { policyId, version } })
      emit('policy.rollback_proposed', actor, record.policy, { draftId: record.id, previousVersion: version })
      return clone(record)
    },

    /** Replay the draft against recorded proposals, run the invariants, and attach what depends on it. */
    compare(draftIds, { actor, scenarios = [], at, expectedRevisions } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'compare policy drafts')
      if (!Array.isArray(draftIds) || !draftIds.length || draftIds.length > 20 || new Set(draftIds).size !== draftIds.length) fail('SIMULATION_INVALID', 'Choose between one and twenty distinct drafts.')
      const candidates = draftIds.map((id) => {const record=draftIn(state,id);authorizePolicy(actor,record.policy,'write');if(expectedRevisions&&expectedRevisions[id]!== (record.revision||1))fail('REVISION_CONFLICT','A selected candidate changed; reload it.');return record.policy})
      for (const policy of candidates) authorizePolicy(actor, policy, 'write')
      validateSimulationScopes({ actor, policies: candidates, scenarios })
      const catalogs = candidates.map((policy) => simulationCatalog({ actor, policy }))
      const distinct = (items) => [...new Map(items.map((item) => [policyContentHash(item), item])).values()]
      return simulatePolicySet({ baseline: state.published, visiblePolicyIds: [...candidates, ...state.published.filter((p) => readablePolicy(actor, p))].map((p) => p.id), candidates, scenarios, at, workUnits, scopes: distinct(catalogs.flatMap((c) => c.scopes)), requirements: distinct(catalogs.flatMap((c) => c.requirements)), organizationSnapshot: distinct(catalogs.flatMap((c) => c.organizationSnapshot)) })
    },

    simulate(draftId, { actor, proposals = [], scenarios = [], at, scenarioPin, expectedRevision, caseSet = 'synthetic' } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'simulate a policy change')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'write')
      if(expectedRevision!==undefined&&expectedRevision!==(draftIn(state,draftId).revision||1))fail('REVISION_CONFLICT','The draft changed; reload it before simulation.')
      if (scenarioPin !== undefined && scenarioPin !== scenarioRevision(draftId)) fail('REVISION_CONFLICT', 'Scenario inputs changed; reload them before simulation.')
      if (!['draft', 'in_review', 'approved'].includes(current.status)) fail('INVALID_STATE', `A ${current.status} draft cannot be simulated.`)
      if (current.author.id !== actor.id) fail('AUTHOR_ONLY', 'Only the author replaces a draft assurance report.')
      validateSimulationScopes({ actor, policies: [current.policy], scenarios })
      const catalog = simulationCatalog({ actor, policy: current.policy })
      const analysis = simulatePolicySet({ baseline: state.published, visiblePolicyIds: [current.policy, ...state.published.filter((p) => readablePolicy(actor, p))].map((p) => p.id), candidates: [current.policy], scenarios, proposals, at: at || current.policy.effectiveFrom, workUnits, ...catalog })
      const result = replayPolicyChange({ history: state.published, candidate: current.policy, proposals: proposals.slice(0, 500), workUnits })
      const invariants = invariantsFor(state, current.policy)
      const requalification = requalificationReport({
        candidate: current.policy,
        predecessor: latestPublished(state, current.policy.id),
        active: inForceAt(state, current.policy).filter((p) => readablePolicy(actor, p)),
        proposals,
        artifacts: typeof artifacts === 'function' ? artifacts() : artifacts,
        workUnits,
      })
      const simulation = transact((s) => {
        const record = draftIn(s, draftId)
        const changes = new Map()
        for (const { proposalId, ...change } of result.changed) {
          const hash = policyContentHash(change)
          if (!changes.has(hash)) changes.set(hash, { ...change, count: 0 })
          changes.get(hash).count++
        }
        const { ids, ...openRequests } = requalification.openRequests
        const comparison = comparisonOf(result)
        const priorRuns = record.runs || []
        const version = (priorRuns.at(-1)?.version || 0) + 1
        const run = { runId: `${draftId}-run-${version}`, version, at: now(), draftRevision: record.revision || 1, caseSet, caseCount: result.summary.replayed, summary: result.summary, comparison, binding: bindingFor(record) }
        record.runs = [...priorRuns, run].slice(-RUN_HISTORY_LIMIT)
        record.simulation = { run: (({ binding, ...rest }) => clone(rest))(run), at: run.at, binding: bindingFor(record), analysis, summary: result.summary, changed: [...changes.values()].slice(0, 200), truncated: changes.size > 200 || proposals.length > 500, invariants: { ...invariants, examples: invariants.examples.map(({ facts, ...example }) => example) }, requalification: { ...requalification, openRequests } }
        record.reviews = []; record.status = 'draft'
        record.requiredReviews = Math.max(record.requiredReviews, recount(s, record))
        return clone(record.simulation)
      })
      emit('policy.simulated', actor, current.policy, {
        draftId, ...result.summary, invariantsOk: invariants.ok, invariantStates: invariants.states, dependents: requalification.total,
      })
      return simulation
    },

    submit(draftId, { actor } = {}) {
      requireRole(actor, POLICY_AUTHOR_ROLE, 'submit a policy change')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'write')
      if (current.status !== 'draft') fail('INVALID_STATE', `A ${current.status} draft cannot be submitted.`)
      if (current.author.id !== actor.id) fail('AUTHOR_ONLY', 'Only the author submits a draft for review.')
      if (!current.simulation) fail('SIMULATION_REQUIRED', 'Simulate the change against history before asking for review.')
      requireFresh(current)
      if (current.simulation.analysis?.blocking) fail('SIMULATION_BLOCKED', 'Resolve the blocking consistency, scenario or requirement findings and simulate again.')
      // Re-run against what is in force now, not only the result stored at simulation time.
      refuseBrokenInvariants(invariantsFor(state, current.policy))
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        next.status = 'in_review'
        next.submittedAt = now()
        next.dueAt = reviewDueFrom(next.submittedAt)
        next.requiredReviews = Math.max(next.requiredReviews, recount(s, next))
        return clone(next)
      })
      emit('policy.submitted', actor, record.policy, { draftId, requiredReviews: record.requiredReviews })
      return record
    },

    review(draftId, { actor, decision, rationale } = {}) {
      requireRole(actor, POLICY_REVIEWER_ROLE, 'review a policy change')
      const current = draftIn(state, draftId)
      authorizePolicy(actor, current.policy, 'review')
      if (current.status !== 'in_review') fail('INVALID_STATE', `A ${current.status} draft is not open for review.`)
      if (current.author.id === actor.id) fail('SEPARATION_OF_DUTIES', 'The author cannot review their own change.')
      if (current.reviews.some((review) => review.actorId === actor.id)) fail('ALREADY_REVIEWED', 'You have already reviewed this change.')
      if (!['approve', 'reject', 'changes'].includes(decision)) fail('DECISION_INVALID', 'Decide approve, reject or changes.')
      if (!text(rationale)) fail('RATIONALE_REQUIRED', 'Record a rationale for the review.')
      requireFresh(current)
      const record = transact((s) => {
        const next = draftIn(s, draftId)
        const entry = { actorId: actor.id, roles: [...actor.roles], decision, rationale: text(rationale), at: now(), binding: bindingFor(next) }
        if (decision === 'changes') {
          // Ask for changes: the draft goes back to its author. The earlier reviews and this request are kept as history; the
          // simulation no longer stands, so the author revises or simulates again and resubmits for fresh independent reviews.
          next.reviewHistory = [...(next.reviewHistory || []), ...next.reviews, entry]
          next.reviews = []; next.simulation = null; next.status = 'draft'
          return clone(next)
        }
        next.reviews.push(entry)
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
      authorizePolicy(actor, current.policy, 'write')
      if (current.status !== 'approved') fail('NOT_APPROVED', `A ${current.status} draft cannot be published.`)
      const { policy } = current
      // Rewriting the past would change what earlier decisions mean; effective dating is how rules change.
      if (Date.parse(policy.effectiveFrom) < Date.parse(now())) fail('BACKDATING_NOT_ALLOWED', 'A policy cannot take effect in the past.')
      if (state.published.some((item) => item.id === policy.id && item.version >= policy.version)) fail('VERSION_CONFLICT', 'A newer version was published since this draft; draft again.')
      if (state.published.some((item) => item.id === policy.id && Date.parse(item.effectiveFrom) >= Date.parse(policy.effectiveFrom))) fail('POLICY_DATE_CONFLICT', 'A successor must take effect after the latest published version.')
      requireFresh(current)
      if (current.simulation.analysis?.blocking) fail('SIMULATION_BLOCKED', 'Resolve blocking simulation findings before publication.')
      if (current.reviews.some((review) => review.actorId === current.author.id || policyContentHash(review.binding) !== policyContentHash(bindingFor(current)))) fail('ASSURANCE_STALE', 'Independent reviews must match the exact candidate and baseline.')
      if (current.reviews.some((review) => review.decision === 'approve' && !reviewerAuthorized(review, policy))) fail('ASSURANCE_STALE', 'Reviewer authority changed; obtain fresh independent reviews.')
      // Other policies may have been published since review; the invariants must hold against what is in force now.
      refuseBrokenInvariants(invariantsFor(state, policy))
      transact((s) => {
        for (const previous of s.published) {
          if (previous.id === policy.id && (!previous.effectiveUntil || Date.parse(previous.effectiveUntil) > Date.parse(policy.effectiveFrom))) {
            previous.effectiveUntil = policy.effectiveFrom
            if (previous.metadata?.exception) previous.metadata.exception.expiresAt = policy.effectiveFrom
          }
        }
        const reviewers = current.reviews.filter((r) => r.decision === 'approve').map((r) => ({ actorId: r.actorId, at: r.at }))
        s.published.push({ ...clone(policy), publication: { draftId, candidateHash: current.simulation.binding.candidate, reviewers,
          sourceInterpretations: (policy.metadata?.ruleMappings || []).map((r) => ({ sourceId: r.sourceId, ruleId: r.ruleId, approvedBy: reviewers.map((reviewer) => reviewer.actorId) })), at: now() } })
        const record = draftIn(s, draftId)
        record.status = 'published'
        record.publishedAt = now()
      })
      emit('policy.published', actor, policy, { draftId, effectiveFrom: policy.effectiveFrom })
      return clone(policy)
    },

    reload() { state = load() },
  }
  // Every mutation reads current durable state under the same cross-process
  // lock. Publication validation and persistence cannot interleave with a
  // competing version or scope configuration update.
  const writes = new Set(['seed', 'seedMissing', 'draft', 'propose', 'adopt', 'revise', 'rollback', 'simulate', 'submit', 'review', 'publish'])
  for (const name of Object.keys(registry)) {
    if (name === 'reload') continue
    const run = registry[name]
    registry[name] = (...args) => {
      const execute = () => { state = load(); return run(...args) }
      return (writes.has(name)||name==='compare') && storage.withLock ? storage.withLock(key, execute) : execute()
    }
  }
  return registry
}
