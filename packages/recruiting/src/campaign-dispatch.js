import { CHANNEL_PROFILES, approvalState, canonical, mediaProblems, sendGate, sha256 } from './campaign-package.js'

/**
 * Channel dispatch (step 8.52.5). An adapter takes one rendered channel payload and returns one normalized outcome.
 * `dispatchPackage` accepts only a frozen package that passes the send gate (approved, in date, unchanged, cohort snapshot
 * fresh), renders each channel's payload from the governed sections, runs the preflight and the adapter, and returns a
 * delivery record per channel that ties the outcome to the package version, the cohort snapshot and the decision chain.
 *
 * No real provider is called here. The default email and SMS adapters are simulated (they report `simulated`, never
 * `sent`), and the Instagram adapter is dry-run only: it validates the payload and refuses live publication with an
 * explicit reason (assumption Q1). A real provider is an adapter passed in later, with its credentials set up through the
 * setup orchestrator (G-031).
 */

export const OUTCOME_STATUS = Object.freeze(['sent', 'simulated', 'dry-run', 'refused', 'failed'])
const SMS_SEGMENT = 160
const EMAIL_SUBJECT_MAX = 150
const INSTAGRAM_HASHTAG_MAX = 30

const text = (value) => String(value ?? '').trim()

/** The channel's payload as it would be handed to a provider, rendered from the frozen variant (never from free text). */
export const renderPayload = (pkg, channel) => {
  const variant = pkg.variants[channel]
  if (!variant) return null
  const [first, ...rest] = variant.body.split('\n\n')
  if (channel === 'email') return { channel, subject: text(first).slice(0, EMAIL_SUBJECT_MAX), body: rest.length ? rest.join('\n\n') : variant.body, media: variant.media }
  if (channel === 'sms') return { channel, body: variant.body, segments: Math.max(1, Math.ceil(variant.body.length / SMS_SEGMENT)) }
  return { channel, caption: variant.body, media: variant.media }
}

/**
 * Payload checks that depend on the channel's own rules, plus a fresh check of each media asset against the library:
 * the asset must still be the frozen version and still meet the channel's format, size, shape, length and accessibility
 * rules. Returns problem codes with the asset id where one applies; an empty list means it may go.
 */
export const preflightPayload = (pkg, channel, registry) => {
  const problems = []
  const add = (code, detail = {}) => problems.push({ code, channel, ...detail })
  const payload = renderPayload(pkg, channel)
  if (!CHANNEL_PROFILES[channel]) return [{ code: 'CHANNEL_UNKNOWN', channel }]
  if (!payload) return [{ code: 'CHANNEL_NOT_IN_PACKAGE', channel }]
  const body = payload.body ?? payload.caption
  if (!text(body)) add('PAYLOAD_EMPTY')
  if (body.length > CHANNEL_PROFILES[channel].maxTextChars) add('PAYLOAD_TOO_LONG')
  if (channel === 'email' && !text(payload.subject)) add('EMAIL_SUBJECT_MISSING')
  if (channel === 'instagram' && (body.match(/#\w+/g) ?? []).length > INSTAGRAM_HASHTAG_MAX) add('INSTAGRAM_TOO_MANY_HASHTAGS')
  if (channel === 'instagram' && !(payload.media ?? []).length) add('INSTAGRAM_MEDIA_REQUIRED')
  for (const item of pkg.media.filter((entry) => entry.channel === channel)) {
    const asset = registry?.media?.[item.id]
    if (!asset) { add('MEDIA_UNKNOWN', { id: item.id }); continue }
    if (asset.version !== item.version) add('MEDIA_VERSION_CHANGED', { id: item.id })
    if (asset.status !== 'approved') add('MEDIA_NOT_APPROVED', { id: item.id })
    for (const code of mediaProblems(asset, channel)) add(code, { id: item.id })
  }
  return problems
}

/** Preflight for every channel of a package, for use before it is submitted for approval and again before sending. */
export const preflightPackage = (pkg, registry) => {
  const byChannel = Object.fromEntries(pkg.channels.map((channel) => [channel, preflightPayload(pkg, channel, registry)]))
  return { ok: Object.values(byChannel).every((list) => list.length === 0), byChannel }
}

const outcome = (channel, status, extra = {}) => ({ channel, status, reason: extra.reason ?? null, retryable: extra.retryable ?? false, providerRef: extra.providerRef ?? null, details: extra.details ?? {} })

/** The simulated email and SMS adapters: they accept a valid payload and say so, without contacting anyone. */
export const simulatedAdapter = (channel) => Object.freeze({
  channel, mode: 'simulated',
  send: (payload, context) => outcome(channel, 'simulated', { providerRef: `sim-${channel}-${sha256(canonical([payload, context.packageId, context.version])).slice(0, 12)}`, details: { intended: context.cohortCount } }),
})

/** The Instagram adapter: validates, then declines to publish. Live publishing needs credentials and a policy check first. */
export const dryRunInstagramAdapter = Object.freeze({
  channel: 'instagram', mode: 'dry-run',
  send: (payload) => outcome('instagram', 'dry-run', { reason: 'LIVE_PUBLISH_UNAVAILABLE', details: { captionChars: payload.caption.length, media: payload.media.length } }),
})

export const defaultAdapters = () => ({ email: simulatedAdapter('email'), sms: simulatedAdapter('sms'), instagram: dryRunInstagramAdapter })

/**
 * Dispatch a frozen package. Returns { ok: false, problems } when the package may not go at all (send gate), otherwise
 * { ok: true, deliveries } with one record per channel; a channel whose preflight fails is `refused` with its problems,
 * and an adapter that throws is `failed` and marked retryable. One channel failing does not stop the others.
 */
export const dispatchPackage = (pkg, decisions, registry, { adapters = defaultAdapters(), now = Date.now() } = {}) => {
  const gate = sendGate(pkg, decisions, now)
  if (!gate.ok) return { ok: false, problems: gate.problems }
  const state = approvalState(pkg, decisions, now)
  if (state !== 'approved') return { ok: false, problems: [{ code: 'NOT_APPROVED', state }] }
  const chain = decisions.filter((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash && item.decision === 'approve')
    .map(({ reviewer, orgId, decidedAt, expiresAt, rationale }) => ({ reviewer, orgId, decidedAt, expiresAt, rationale }))
  const context = { packageId: pkg.id, version: pkg.version, cohortCount: pkg.cohort.count }
  const deliveries = pkg.channels.map((channel) => {
    const base = { packageId: pkg.id, version: pkg.version, contentHash: pkg.contentHash, cohortSnapshotId: pkg.cohort.snapshotId, approvals: chain, at: new Date(now).toISOString() }
    const problems = preflightPayload(pkg, channel, registry)
    if (problems.length) return { ...base, ...outcome(channel, 'refused', { reason: 'PREFLIGHT_FAILED', details: { problems } }) }
    const adapter = adapters[channel]
    if (!adapter) return { ...base, ...outcome(channel, 'refused', { reason: 'NO_ADAPTER' }) }
    try {
      const result = adapter.send(renderPayload(pkg, channel), context)
      if (!OUTCOME_STATUS.includes(result?.status)) return { ...base, ...outcome(channel, 'failed', { reason: 'ADAPTER_RESULT_INVALID', retryable: false }) }
      return { ...base, ...outcome(channel, result.status, result), mode: adapter.mode }
    } catch (error) {
      return { ...base, ...outcome(channel, 'failed', { reason: 'ADAPTER_ERROR', retryable: true, details: { message: text(error?.message).slice(0, 200) } }) }
    }
  })
  return { ok: true, deliveries }
}

/** One line per delivery for the audit view: what happened on which channel, tied to the exact version and cohort. */
export const deliveryTrail = (deliveries) => deliveries.map((item) => ({
  channel: item.channel, status: item.status, reason: item.reason, packageId: item.packageId, version: item.version,
  cohortSnapshotId: item.cohortSnapshotId, approvers: item.approvals.map((entry) => entry.reviewer), at: item.at, retryable: item.retryable,
}))
