import { PROPOSAL_EFFECTS } from './proposal-effects.js'
import { createEvent } from '../../../src/contracts/event.js'

/**
 * The outbox (step 7.3.2). Approving a proposal for an outbox unit (proposal-effects.js) produces exactly one action package
 * for each such step: what, for whom by id, who approved and under which policy versions. The package is handed to the
 * configured destination, which acknowledges it; a package that cannot be delivered is retried and then reported.
 *
 *   pending       created or waiting for its next attempt
 *   delivered     the destination accepted the hand-off but has not yet confirmed it
 *   acknowledged  the destination confirmed this exact package by its idempotency key
 *   failed        every attempt was used; an alert is open until a person asks for a retry
 *
 * A package is identified by its proposal and step, so creating it again (a retry, a second approval call, a restart) finds
 * the one that exists. Each attempt is written down before it is sent and sent with the package id as the idempotency key,
 * so a crash during a send repeats the same request, never a different package. A store that cannot be read stops the
 * platform from starting: starting empty would create every package a second time.
 */
export const OUTBOX_STORE = 'action-outbox-v1'
export const OUTBOX_STATUSES = Object.freeze(['pending', 'delivered', 'acknowledged', 'failed'])
export const OUTBOX_PROPOSAL_STATUSES = Object.freeze(['approved', 'executed', 'observed'])
export const OUTBOX_MAX_ATTEMPTS = 5
export const OUTBOX_BACKOFF_MS = Object.freeze([60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000])
export const OUTBOX_ACK_WINDOW_MS = 15 * 60_000

const SYSTEM = Object.freeze({ kind: 'system', id: 'action-outbox' })
const KEY_OK = /^[A-Za-z][A-Za-z0-9_]{0,59}$/
// Names that suggest personal, medical, financial-account or free-text content. Such a field never travels, whatever its value.
const WITHHELD_KEY = /ssn|social|diagnos|medical|health|disab|accommodat|income|note|comment|descri|detail|reason|rationale|narrative|message|body|text|summary|address|phone|email|birth|dob|password|secret|token|credential|account/i
const ID_LIKE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/
const CODE_OK = /^[a-z][a-z0-9_]{0,59}$/

const plus = (at, ms) => new Date(Date.parse(at) + ms).toISOString()
const clone = (value) => JSON.parse(JSON.stringify(value))

/** The fields a destination may receive from a step: identifiers, numbers and yes/no values, never free text. */
export const packageFields = (payload, { restricted = false } = {}) => {
  if (restricted || !payload || typeof payload !== 'object' || Array.isArray(payload)) return {}
  const scalar = (value) => (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && ID_LIKE.test(value)))
  const fields = {}
  for (const [name, value] of Object.entries(payload)) {
    if (!KEY_OK.test(name) || WITHHELD_KEY.test(name)) continue
    if (scalar(value)) fields[name] = value
    else if (Array.isArray(value) && value.length > 0 && value.length <= 20 && value.every(scalar)) fields[name] = [...value]
  }
  return fields
}

export const outboxPackageId = (proposalId, stepIndex) => `${proposalId}.${stepIndex}`

export const createActionOutbox = ({
  storage,
  /** () => proposal records, read without any side effect (proposals.snapshot). */
  records,
  /** The ledger: audit.append. Every change of a package is written to it. */
  audit,
  /** async ({ package, idempotencyKey }) => { ok, acknowledged?, code? }; null means no destination is set up. */
  destination = null,
  /** (workUnitId) => true when the unit belongs to a protected workspace, so only ids travel. */
  isRestricted = () => false,
  failed = () => false,
  onAlert = () => {},
  now = () => new Date().toISOString(),
  maxAttempts = OUTBOX_MAX_ATTEMPTS,
  backoffMs = OUTBOX_BACKOFF_MS,
  ackWindowMs = OUTBOX_ACK_WINDOW_MS,
} = {}) => {
  const raw = storage.getItem(OUTBOX_STORE)
  let packages
  try { packages = raw ? JSON.parse(raw) : {} } catch { throw new Error('The action outbox store is unreadable. Restore it from backup before starting.') }
  if (!packages || typeof packages !== 'object' || Array.isArray(packages)) throw new Error('The action outbox store is unreadable. Restore it from backup before starting.')
  const inflight = new Map()
  const save = () => storage.setItem(OUTBOX_STORE, JSON.stringify(packages))
  const durable = () => { try { save() } catch { return false } return !failed() }
  const record = (type, pkg, payload = {}) => audit.append({
    event: createEvent({
      type,
      entityRefs: [{ type: 'proposal', id: pkg.proposalId }, { type: 'action-package', id: pkg.id }, { type: 'person', id: pkg.subjectId }],
      actor: SYSTEM, at: now(), causedBy: { proposalId: pkg.proposalId }, policyVersions: pkg.policyVersions,
      payload: { workUnitId: pkg.workUnitId, status: pkg.status, attempts: pkg.attempts, ...payload },
    }),
  })
  const view = (pkg) => clone(pkg)
  const configured = () => Boolean(destination && (typeof destination.configured !== 'function' || destination.configured()))

  const build = (proposal, step, index, effect) => ({
    id: outboxPackageId(proposal.id, index),
    proposalId: proposal.id,
    stepIndex: index,
    workUnitId: step.workUnitId,
    recipient: effect.recipient,
    system: effect.system,
    target: effect.target,
    subjectId: proposal.intent?.subject?.id ?? null,
    approvedBy: proposal.approvals.map(({ actorId, role, at }) => ({ actorId, role, at })),
    approvedAt: proposal.approvals.at(-1)?.at ?? null,
    policyVersions: clone(proposal.decision?.policyVersions || []),
    fields: packageFields(step.payload, { restricted: isRestricted(step.workUnitId) }),
    status: 'pending',
    attempts: 0,
    createdAt: now(),
    attemptedAt: null,
    nextAttemptAt: null,
    deliveredAt: null,
    acknowledgedAt: null,
    failedAt: null,
    lastCode: null,
  })

  /** Creates the package for each outbox step of an approved proposal; finds the existing one when it was already made. */
  const enqueue = (proposal) => {
    if (!proposal || !OUTBOX_PROPOSAL_STATUSES.includes(proposal.status) || !proposal.approvals?.length) return []
    const made = []
    proposal.steps.forEach((step, index) => {
      const effect = PROPOSAL_EFFECTS[step.workUnitId]
      if (effect?.kind !== 'outbox' || packages[outboxPackageId(proposal.id, index)]) return
      const pkg = build(proposal, step, index, effect)
      packages[pkg.id] = pkg
      made.push(pkg)
    })
    if (!made.length) return []
    if (!durable()) { for (const pkg of made) delete packages[pkg.id]; return [] }
    for (const pkg of made) record('platform.outbox_package_created', pkg, { recipient: pkg.recipient, approvedBy: pkg.approvedBy.length })
    return made.map(view)
  }

  /** Every approved proposal has its packages, including one approved just before a crash. */
  const reconcile = () => (records() || []).flatMap((proposal) => enqueue(proposal))

  const fail = (pkg, code) => {
    pkg.status = 'failed'; pkg.failedAt = now(); pkg.nextAttemptAt = null; pkg.lastCode = code
    save()
    record('platform.outbox_package_failed', pkg, { code, alert: true })
    onAlert({ kind: 'failed', packageId: pkg.id, proposalId: pkg.proposalId, code })
  }

  const dispatchOne = async (id) => {
    const pkg = packages[id]
    if (!pkg) return null
    if (pkg.status === 'acknowledged' || pkg.status === 'failed') return view(pkg)
    if (!configured()) {
      if (pkg.lastCode !== 'not_configured') { pkg.lastCode = 'not_configured'; save(); record('platform.outbox_package_waiting', pkg, { code: 'not_configured', alert: true }) }
      return view(pkg)
    }
    // Written down before it is sent: a crash during the send repeats this attempt with the same idempotency key.
    pkg.attempts += 1; pkg.attemptedAt = now(); pkg.nextAttemptAt = null
    if (!durable()) { pkg.attempts -= 1; return { ...view(pkg), lastCode: 'storage_unavailable' } }
    let result
    try { result = await destination.send({ package: view(pkg), idempotencyKey: pkg.id }) } catch { result = { ok: false, code: 'connection_failed' } }
    if (result?.ok === true) {
      pkg.lastCode = null
      if (result.acknowledged === true) {
        pkg.status = 'acknowledged'; pkg.acknowledgedAt = now(); pkg.deliveredAt ||= pkg.acknowledgedAt; pkg.nextAttemptAt = null
        save(); record('platform.outbox_package_acknowledged', pkg)
      } else if (pkg.attempts >= maxAttempts) {
        fail(pkg, 'unconfirmed')
      } else {
        pkg.status = 'delivered'; pkg.deliveredAt ||= now(); pkg.nextAttemptAt = plus(now(), ackWindowMs)
        save(); record('platform.outbox_package_delivered', pkg)
      }
      return view(pkg)
    }
    const code = typeof result?.code === 'string' && CODE_OK.test(result.code) ? result.code : 'delivery_not_accepted'
    if (pkg.attempts >= maxAttempts) fail(pkg, code)
    else {
      pkg.status = 'pending'; pkg.lastCode = code; pkg.nextAttemptAt = plus(now(), backoffMs[Math.min(pkg.attempts - 1, backoffMs.length - 1)])
      save(); record('platform.outbox_package_retry_scheduled', pkg, { code })
    }
    return view(pkg)
  }

  /** One attempt at a time for a package; a second caller gets the attempt already under way. */
  const dispatch = (id) => {
    if (!inflight.has(id)) inflight.set(id, dispatchOne(id).finally(() => inflight.delete(id)))
    return inflight.get(id)
  }

  const due = (pkg) => (pkg.status === 'pending' || pkg.status === 'delivered')
    && (!pkg.nextAttemptAt || Date.parse(pkg.nextAttemptAt) <= Date.parse(now()))

  /** Attempts every package that is waiting and due: first sends, retries, and re-sends of ones never confirmed. */
  const runDue = async () => {
    const created = reconcile().length
    const results = []
    for (const pkg of Object.values(packages).filter(due)) results.push(await dispatch(pkg.id))
    return { created, attempted: results.length, acknowledged: results.filter((item) => item?.status === 'acknowledged').length, failed: results.filter((item) => item?.status === 'failed').length }
  }

  /** A person puts a failed package back in the queue; its attempts start again and the same idempotency key is used. */
  const retry = (id, actor) => {
    const pkg = packages[id]
    if (!pkg) return null
    if (pkg.status !== 'failed') return { error: 'NOT_FAILED' }
    pkg.status = 'pending'; pkg.attempts = 0; pkg.failedAt = null; pkg.nextAttemptAt = null
    save()
    record('platform.outbox_package_retry_requested', pkg, { requestedBy: actor?.id ?? null })
    return view(pkg)
  }

  const alerts = () => Object.values(packages).flatMap((pkg) => {
    if (pkg.status === 'failed') return [{ kind: 'failed', packageId: pkg.id, proposalId: pkg.proposalId, code: pkg.lastCode, since: pkg.failedAt }]
    if (pkg.status === 'pending' && pkg.lastCode === 'not_configured') return [{ kind: 'not_configured', packageId: pkg.id, proposalId: pkg.proposalId, code: 'not_configured', since: pkg.createdAt }]
    return []
  })

  return Object.freeze({
    enqueue,
    reconcile,
    dispatch,
    runDue,
    retry,
    alerts,
    configured,
    get: (id) => (packages[id] ? view(packages[id]) : null),
    list: ({ status } = {}) => Object.values(packages).filter((pkg) => !status || pkg.status === status).map(view),
    forProposal: (proposalId) => Object.values(packages).filter((pkg) => pkg.proposalId === proposalId).map(({ id, status }) => ({ id, status })),
  })
}
