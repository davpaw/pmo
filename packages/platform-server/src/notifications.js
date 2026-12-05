import { sha256Hex } from '@highered/demo-state'
import { createEvent } from '../../../src/contracts/event.js'
import { PROPOSAL_EFFECTS, approvalNotice } from './proposal-effects.js'
import { isDestinationFor } from './notification-provider.js'

/**
 * Telling people when a decision is needed, made, or fails (step 7.3.7).
 *
 * Three kinds of message, each sent once by the channel the person chose (email or SMS):
 *   approval_requested  to the people who can decide a request waiting for approval
 *   decision_outcome    to the person who asked, the person it is for, and the approvers, once it is approved, declined or expires
 *   package_failed      to the administrators who own the outbox, when an approved action package could not be delivered
 *
 * A message is made only for a person who has chosen a channel, for something that happened after they chose it, and it is
 * sent only while they hold the consent for that channel (notifications:email or notifications:sms, from the consent store).
 * Withdrawing consent stops a message that is still waiting. Nothing is sent during the person's quiet hours: the message
 * waits until they end. A message is identified by what it is about and who it is for, so a second sweep, a retry or a
 * restart finds the one that exists, and the provider receives that id as its idempotency key.
 *
 * A message carries a reference, fixed wording and, for a request, the sentence that says what approving does. It never
 * carries a rationale, a payload field or any text a person typed. The address or number is kept with the person's
 * choice, goes only to the provider, and is never written to the ledger or to a message record.
 */
export const NOTIFY_STORE = 'notifications-v1'
export const NOTIFY_CHANNELS = Object.freeze(['email', 'sms'])
export const NOTIFY_CONSENT_SCOPES = Object.freeze({ email: 'notifications:email', sms: 'notifications:sms' })
export const NOTIFY_KINDS = Object.freeze(['approval_requested', 'decision_outcome', 'package_failed'])
export const NOTIFY_MAX_ATTEMPTS = 4
export const NOTIFY_BACKOFF_MS = Object.freeze([60_000, 5 * 60_000, 15 * 60_000])
export const DEFAULT_QUIET_HOURS = Object.freeze({ start: '21:00', end: '08:00' })
export const OWNER_ROLE = 'institution-admin'

const SYSTEM = Object.freeze({ kind: 'system', id: 'notifications' })
const SMS_LIMIT = 320
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const ROLE = /^[A-Za-z][A-Za-z0-9_-]{0,59}$/
const ID_LIKE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/
const OUTCOMES = Object.freeze({ approved: 'approved', executed: 'approved', observed: 'approved', rejected: 'rejected', expired: 'expired' })

export class NotificationError extends Error {
  constructor(message, code = 'NOTIFICATION_INVALID') {
    super(message)
    this.name = 'NotificationError'
    this.code = code
  }
}

const clone = (value) => JSON.parse(JSON.stringify(value))
const minutesOf = (time) => { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes }
const refOf = (proposalId) => String(proposalId).replace(/^proposal-/, '').replace(/-/g, '').slice(0, 6)
const who = (personId) => sha256Hex(String(personId)).slice(0, 16)
const roleLabel = (role) => String(role).replace(/^ROLE_/, '').replace(/[_-]/g, ' ').toLowerCase()
const at = (record, statuses) => (record.history || []).find((entry) => statuses.includes(entry.status))?.at ?? null
const lastAt = (record, statuses) => [...(record.history || [])].reverse().find((entry) => statuses.includes(entry.status))?.at ?? null

/** Whether `ms` falls in the person's quiet hours, and if so when they end. */
export const quietWindow = (preferences, ms) => {
  const quiet = preferences?.quietHours
  if (!quiet) return { quiet: false, until: null }
  const start = minutesOf(quiet.start)
  const end = minutesOf(quiet.end)
  if (start === end) return { quiet: false, until: null }
  const minuteNow = Math.floor(ms / 60_000)
  const local = (((minuteNow + (preferences.utcOffsetMinutes || 0)) % 1440) + 1440) % 1440
  const inside = start < end ? local >= start && local < end : local >= start || local < end
  if (!inside) return { quiet: false, until: null }
  return { quiet: true, until: new Date((minuteNow + ((end - local + 1440) % 1440)) * 60_000).toISOString() }
}

const maskDestination = (channel, destination) => (channel === 'email'
  ? `${destination.slice(0, 1)}***${destination.slice(destination.indexOf('@'))}`
  : `***${destination.slice(-2)}`)

export const createNotifier = ({
  storage,
  /** The ledger: audit.append. Every change of a message is written to it, without the address or the text. */
  audit,
  /** () => proposal records, read without any side effect (proposals.snapshot). */
  records,
  /** () => [{ id, proposalId, recipient, failedAt }]: action packages that failed and have not been retried. */
  failedPackages = () => [],
  /** async ({ message, idempotencyKey }) => { ok, code? }; null means no provider is set up. */
  provider = null,
  /** (personId) => consent scopes held, from the server's consent store. */
  consentFor = () => [],
  failed = () => false,
  now = () => new Date().toISOString(),
  maxAttempts = NOTIFY_MAX_ATTEMPTS,
  backoffMs = NOTIFY_BACKOFF_MS,
} = {}) => {
  const raw = storage.getItem(NOTIFY_STORE)
  let state
  try { state = raw ? JSON.parse(raw) : { startedAt: now(), preferences: {}, messages: {} } } catch { throw new Error('The notification store is unreadable. Restore it from backup before starting.') }
  if (!state || typeof state !== 'object' || Array.isArray(state) || typeof state.startedAt !== 'string' || typeof state.preferences !== 'object' || typeof state.messages !== 'object' || !state.preferences || !state.messages) {
    throw new Error('The notification store is unreadable. Restore it from backup before starting.')
  }
  if (state.receipts !== undefined && (!state.receipts || typeof state.receipts !== 'object' || Array.isArray(state.receipts) || Object.values(state.receipts).some(rows => !rows || typeof rows !== 'object' || Array.isArray(rows) || Object.values(rows).some(value => typeof value !== 'string' || !Number.isFinite(Date.parse(value)))))) throw new Error('The notification receipt store is unreadable.')
  const save = () => storage.setItem(NOTIFY_STORE, JSON.stringify(state))
  const durable = () => { try { save() } catch { return false } return !failed() }
  const inflight = new Map()
  const running = new Set()

  const record = (type, message, payload = {}) => audit?.append({
    event: createEvent({
      type,
      entityRefs: [{ type: 'proposal', id: message.proposalId }, { type: 'notification', id: message.id }, { type: 'person', id: message.personId }],
      actor: SYSTEM, at: now(), causedBy: { proposalId: message.proposalId },
      payload: { kind: message.kind, channel: message.channel, status: message.status, attempts: message.attempts, ...payload },
    }),
  })

  // ---- people's choices ----------------------------------------------------

  const normalize = (input, roles) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new NotificationError('Send the channel and where to reach you.')
    if (!NOTIFY_CHANNELS.includes(input.channel)) throw new NotificationError('Choose email or sms.', 'NOTIFICATION_CHANNEL_INVALID')
    if (!isDestinationFor(input.channel, input.destination)) throw new NotificationError(input.channel === 'email' ? 'Give an email address.' : 'Give a phone number with its country code, such as +15555550100.', 'NOTIFICATION_DESTINATION_INVALID')
    let quietHours = DEFAULT_QUIET_HOURS
    if (input.quietHours === null) quietHours = null
    else if (input.quietHours !== undefined) {
      const quiet = input.quietHours
      if (!quiet || typeof quiet !== 'object' || !TIME.test(quiet.start) || !TIME.test(quiet.end)) throw new NotificationError('Quiet hours need a start and an end as HH:MM.', 'NOTIFICATION_QUIET_INVALID')
      quietHours = { start: quiet.start, end: quiet.end }
    }
    const offset = input.utcOffsetMinutes === undefined ? 0 : input.utcOffsetMinutes
    if (!Number.isInteger(offset) || offset < -840 || offset > 840) throw new NotificationError('The time zone offset must be whole minutes from UTC, between -840 and 840.', 'NOTIFICATION_OFFSET_INVALID')
    const held = [...new Set((roles || []).filter((role) => typeof role === 'string' && ROLE.test(role)))].slice(0, 20)
    return { channel: input.channel, destination: input.destination, quietHours, utcOffsetMinutes: offset, roles: held }
  }

  const preferences = {
    /** What a person sees of their own choice: never the full address. */
    get(personId) {
      const own = state.preferences[personId]
      if (!own) return null
      return { channel: own.channel, destinationHint: maskDestination(own.channel, own.destination), quietHours: own.quietHours ? { ...own.quietHours } : null, utcOffsetMinutes: own.utcOffsetMinutes, consentScope: NOTIFY_CONSENT_SCOPES[own.channel], updatedAt: own.updatedAt }
    },
    /** `roles` are the roles the person signed in with, so a request for a role reaches the people who hold it. */
    set(personId, input, { roles = [] } = {}) {
      if (!personId) throw new NotificationError('Notifications belong to a signed-in person.')
      if (input && input.channel === null) { preferences.clear(personId); return null }
      const next = normalize(input, roles)
      const previous = state.preferences[personId]
      const candidate = { ...state, preferences: { ...state.preferences, [personId]: { ...next, createdAt: previous?.createdAt ?? now(), updatedAt: now() } } }
      storage.setItem(NOTIFY_STORE, JSON.stringify(candidate))
      state = candidate
      return preferences.get(personId)
    },
    clear(personId) {
      if (!state.preferences[personId]) return
      const { [personId]: _gone, ...rest } = state.preferences
      const candidate = { ...state, preferences: rest }
      storage.setItem(NOTIFY_STORE, JSON.stringify(candidate))
      state = candidate
    },
  }

  // ---- what should be sent -------------------------------------------------

  const holders = (roles) => Object.entries(state.preferences).filter(([, own]) => own.roles.some((role) => roles.includes(role))).map(([personId, own]) => ({ personId, role: own.roles.find((role) => roles.includes(role)) }))

  const wanted = () => {
    const found = []
    for (const proposal of records() || []) {
      if (!proposal?.id || !ID_LIKE.test(proposal.id)) continue
      const subjectId = proposal.intent?.subject?.id ?? null
      const requesterId = proposal.facts?.requestedBy?.id ?? null
      const taskRoles = (proposal.approvalTasks || []).flatMap((task) => [task.role, task.escalatedTo]).filter(Boolean)
      if (proposal.status === 'awaiting_approval') {
        const open = (proposal.approvalTasks || []).filter((task) => task.status === 'open').flatMap((task) => [task.role, task.escalatedTo]).filter(Boolean)
        const eventAt = lastAt(proposal, ['awaiting_approval']) ?? proposal.createdAt ?? null
        for (const { personId, role } of holders(open)) {
          // Someone who asked for a request, or whom it is about, cannot decide it.
          if (personId === subjectId || personId === requesterId) continue
          found.push({ id: `approval_requested.${proposal.id}.v${proposal.version || 1}.${who(personId)}`, kind: 'approval_requested', proposalId: proposal.id, personId, role, eventAt })
        }
      }
      const outcome = OUTCOMES[proposal.status]
      if (outcome) {
        const eventAt = at(proposal, outcome === 'approved' ? ['approved'] : [proposal.status])
        const deciders = new Set([...(proposal.approvals || []).map((approval) => approval.actorId), ...(proposal.history || []).filter((entry) => entry.status === 'rejected' && entry.actor?.kind === 'person').map((entry) => entry.actor.id)])
        const people = new Map()
        for (const personId of [requesterId, subjectId]) if (personId) people.set(personId, { personId, role: null })
        if ((proposal.history || []).some((entry) => entry.status === 'awaiting_approval')) {
          for (const entry of holders(taskRoles)) if (!deciders.has(entry.personId) && !people.has(entry.personId)) people.set(entry.personId, entry)
        }
        for (const { personId, role } of people.values()) {
          found.push({ id: `decision_outcome.${proposal.id}.${outcome}.${who(personId)}`, kind: 'decision_outcome', proposalId: proposal.id, personId, role, eventAt, outcome })
        }
      }
    }
    for (const pkg of failedPackages() || []) {
      if (!pkg?.id || !ID_LIKE.test(pkg.id) || !pkg.proposalId) continue
      for (const { personId, role } of holders([OWNER_ROLE])) {
        found.push({ id: `package_failed.${pkg.id}.${Date.parse(pkg.failedAt) || 0}.${who(personId)}`, kind: 'package_failed', proposalId: pkg.proposalId, packageId: pkg.id, personId, role, eventAt: pkg.failedAt ?? null })
      }
    }
    return found
  }

  // In-app decision notices do not require an email address or permission to send messages.
  // Only subject/requester outcomes are exposed here; staff delivery diagnostics remain separate.
  const inbox = (personId) => wanted().filter(item => item.personId === personId && item.kind === 'decision_outcome' && item.role === null)
    .map(item => ({ id: item.id, proposalId: item.proposalId, kind: item.kind, outcome: item.outcome, at: item.eventAt, readAt: state.receipts?.[personId]?.[item.id] ?? null }))
  const markRead = (personId, id) => {
    const notice = inbox(personId).find(item => item.id === id)
    if (!notice) throw new NotificationError('No such notice.', 'NOTIFICATION_NOT_FOUND')
    if (notice.readAt) return notice
    const readAt = now()
    const candidate = { ...state, receipts: { ...(state.receipts || {}), [personId]: { ...(state.receipts?.[personId] || {}), [id]: readAt } } }
    audit?.append({ event: createEvent({ type: 'platform.notification_read_requested', actor: { kind: 'person', id: personId }, at: readAt, entityRefs: [{ type: 'notification', id }, { type: 'person', id: personId }], payload: { proposalId: notice.proposalId } }) })
    try {
      storage.setItem(NOTIFY_STORE, JSON.stringify(candidate))
      if (failed() || storage.getItem(NOTIFY_STORE) !== JSON.stringify(candidate)) throw new Error()
    } catch { throw new NotificationError('The receipt could not be saved.', 'NOTIFICATION_STORAGE_UNAVAILABLE') }
    state = candidate
    return { ...notice, readAt }
  }

  /** Makes the messages that are wanted and do not yet exist. A person who has not chosen a channel, or who chose after
   * the thing happened, is not told about it. */
  const sweep = () => {
    let changed = false
    for (const item of wanted()) {
      if (state.messages[item.id]) continue
      const own = state.preferences[item.personId]
      if (!own) continue
      const since = Math.max(Date.parse(state.startedAt), Date.parse(own.createdAt))
      if (!item.eventAt || !(Date.parse(item.eventAt) >= since)) continue
      const consented = consentFor(item.personId).includes(NOTIFY_CONSENT_SCOPES[own.channel])
      const message = {
        id: item.id, kind: item.kind, proposalId: item.proposalId, personId: item.personId, role: item.role ?? null,
        ...(item.packageId ? { packageId: item.packageId } : {}), ...(item.outcome ? { outcome: item.outcome } : {}),
        channel: own.channel, status: consented ? 'pending' : 'skipped', reason: consented ? null : 'no_consent',
        attempts: 0, createdAt: now(), nextAttemptAt: null, sentAt: null, lastCode: null,
      }
      state.messages[message.id] = message
      changed = true
      if (!consented) record('platform.notification_skipped', message, { reason: 'no_consent' })
    }
    if (changed && !durable()) return false
    return changed
  }

  // ---- the words -----------------------------------------------------------

  const proposalOf = (id) => (records() || []).find((proposal) => proposal.id === id) || null

  const words = (message, proposal) => {
    const ref = refOf(message.proposalId)
    const entry = PROPOSAL_EFFECTS[proposal?.steps?.[0]?.workUnitId]
    if (message.kind === 'approval_requested') {
      const notice = entry ? approvalNotice(entry) : ''
      return {
        subject: `HigherEd: request ${ref} needs your decision`,
        text: `Request ${ref} is waiting for your decision${message.role ? ` as ${roleLabel(message.role)}` : ''}. ${notice} Sign in to HigherEd to review it.`.replace(/\s+/g, ' '),
      }
    }
    if (message.kind === 'decision_outcome') {
      const lead = { approved: 'was approved', rejected: 'was declined', expired: 'expired without a decision' }[message.outcome]
      const effect = message.outcome === 'approved' && entry
        ? (entry.kind === 'record' ? ' It is recorded in HigherEd.' : ` It is sent to ${entry.recipient} to carry out in ${entry.system}; it does not change ${entry.target} by itself.`)
        : ''
      return { subject: `HigherEd: request ${ref} ${lead}`, text: `Request ${ref} ${lead}.${effect} Sign in to HigherEd for the details.` }
    }
    const pkg = (failedPackages() || []).find((item) => item.id === message.packageId)
    return {
      subject: `HigherEd: an approved action for request ${ref} was not delivered`,
      text: `Request ${ref}: the approved action ${message.packageId} could not be delivered${pkg?.recipient ? ` to ${pkg.recipient}` : ''}. It can be retried in HigherEd.`,
    }
  }

  const finish = (message, status, patch = {}) => {
    Object.assign(message, { status, ...patch })
    save()
  }

  const stale = (message) => {
    if (message.kind === 'approval_requested') {
      const proposal = proposalOf(message.proposalId)
      return proposal?.status === 'awaiting_approval' ? false : 'no_longer_open'
    }
    if (message.kind === 'package_failed') return (failedPackages() || []).some((item) => item.id === message.packageId) ? false : 'no_longer_failed'
    return false
  }

  const attempt = async (message) => {
    const own = state.preferences[message.personId]
    if (!own) { finish(message, 'skipped', { reason: 'no_preference' }); record('platform.notification_skipped', message, { reason: 'no_preference' }); return message }
    // The person's current choice is the one that counts.
    message.channel = own.channel
    if (!consentFor(message.personId).includes(NOTIFY_CONSENT_SCOPES[own.channel])) { finish(message, 'skipped', { reason: 'no_consent' }); record('platform.notification_skipped', message, { reason: 'no_consent' }); return message }
    const gone = stale(message)
    if (gone) { finish(message, 'skipped', { reason: gone }); record('platform.notification_skipped', message, { reason: gone }); return message }
    const quiet = quietWindow(own, Date.parse(now()))
    if (quiet.quiet) {
      if (message.status !== 'deferred' || message.nextAttemptAt !== quiet.until) {
        finish(message, 'deferred', { nextAttemptAt: quiet.until, reason: 'quiet_hours' })
        record('platform.notification_deferred', message, { until: quiet.until })
      }
      return message
    }
    if (!provider || (typeof provider.configured === 'function' && !provider.configured())) { message.lastCode = 'not_configured'; return message }
    // The attempt is written down before it is sent: a crash repeats this message with the same key, never another.
    message.attempts += 1
    message.status = 'pending'
    message.reason = null
    message.attemptedAt = now()
    message.nextAttemptAt = null
    if (!durable()) { message.attempts -= 1; return message }
    const { subject, text } = words(message, proposalOf(message.proposalId))
    let answer
    try {
      answer = await provider.send({
        message: { id: message.id, kind: message.kind, channel: own.channel, to: own.destination, subject, text: own.channel === 'sms' && text.length > SMS_LIMIT ? `${text.slice(0, SMS_LIMIT - 1)}…` : text },
        idempotencyKey: message.id,
      })
    } catch { answer = { ok: false, code: 'connection_failed' } }
    if (answer?.ok) {
      finish(message, 'sent', { sentAt: now(), lastCode: null })
      record('platform.notification_sent', message)
    } else if (message.attempts >= maxAttempts) {
      finish(message, 'failed', { lastCode: String(answer?.code || 'failed').slice(0, 60), nextAttemptAt: null })
      record('platform.notification_failed', message, { code: message.lastCode, alert: true })
    } else {
      finish(message, 'pending', { lastCode: String(answer?.code || 'failed').slice(0, 60), nextAttemptAt: new Date(Date.parse(now()) + backoffMs[Math.min(message.attempts - 1, backoffMs.length - 1)]).toISOString() })
    }
    return message
  }

  const track = (promise) => {
    running.add(promise)
    const clean = () => { running.delete(promise) }
    promise.then(clean, clean)
    return promise
  }

  const dispatch = (id) => {
    const message = state.messages[id]
    if (!message || (message.status !== 'pending' && message.status !== 'deferred')) return Promise.resolve(message ? clone(message) : null)
    if (inflight.has(id)) return inflight.get(id)
    const work = attempt(message).then((done) => clone(done)).finally(() => { inflight.delete(id) })
    inflight.set(id, work)
    return work
  }

  /** Sends what is due: new messages, retries whose time has come, and deferred messages whose quiet hours ended. */
  const runDue = () => track((async () => {
    const due = Object.values(state.messages).filter((message) => (message.status === 'pending' || message.status === 'deferred') && (!message.nextAttemptAt || Date.parse(message.nextAttemptAt) <= Date.parse(now())))
    const results = []
    for (const message of due) results.push(await dispatch(message.id))
    return results
  })())

  const view = (message) => clone(message)

  return Object.freeze({
    preferences,
    inbox,
    markRead,
    sweep,
    runDue,
    /** Everything started so far has finished; for tests and for a clean shutdown. */
    idle: async () => { while (running.size) await Promise.allSettled([...running]) },
    configured: () => Boolean(provider && (typeof provider.configured !== 'function' || provider.configured())),
    get: (id) => (state.messages[id] ? view(state.messages[id]) : null),
    list: ({ status, personId } = {}) => Object.values(state.messages).filter((message) => (!status || message.status === status) && (!personId || message.personId === personId)).map(view),
    counts: () => Object.values(state.messages).reduce((total, message) => ({ ...total, [message.status]: (total[message.status] || 0) + 1 }), {}),
  })
}
