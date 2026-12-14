/**
 * Governed multi-channel campaign packages (step 8.52.3). Pure functions, no I/O: a package is assembled only from
 * approved, in-date reusable text sections and approved media assets the author's organization may use, bound to a
 * published cohort, checked against each channel's rules and frozen with a content fingerprint. Approval and the send
 * gate read that freeze record, so a send can always be reconstructed and any later change is detected.
 * Instagram stays adapter-ready: the preflight validates its payload, nothing here publishes (assumption Q1).
 * Every part of a send comes from a reusable section; there is no freeform text path (assumption Q2).
 */

export const CAMPAIGN_CHANNELS = Object.freeze(['email', 'sms', 'instagram'])
export const MEDIA_KINDS = Object.freeze(['image', 'video', 'audio'])
export const APPROVAL_TTL_HOURS = 72
export const SNAPSHOT_MAX_AGE_HOURS = 24 * 7

/** What each channel accepts. Accessibility fields are required wherever the channel shows or plays the media. */
export const CHANNEL_PROFILES = Object.freeze({
  email: Object.freeze({
    id: 'email', maxTextChars: 10000, media: Object.freeze({
      image: Object.freeze({ formats: ['png', 'jpg', 'gif'], maxBytes: 5_000_000, requires: ['altText'] }),
    }),
  }),
  sms: Object.freeze({ id: 'sms', maxTextChars: 320, media: Object.freeze({}) }),
  instagram: Object.freeze({
    id: 'instagram', maxTextChars: 2200, media: Object.freeze({
      image: Object.freeze({ formats: ['png', 'jpg'], maxBytes: 8_000_000, aspect: [0.8, 1.91], requires: ['altText'] }),
      video: Object.freeze({ formats: ['mp4'], maxBytes: 100_000_000, aspect: [0.5625, 1.91], seconds: [3, 90], requires: ['transcriptRef'] }),
    }),
  }),
})

const text = (value) => String(value ?? '').trim()
const time = (value) => Date.parse(value)
const hours = (ms) => ms / 3_600_000

/** A stable string of a value: object keys sorted, so equal content always gives the same text. */
export const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}

const K = Uint32Array.from('428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5 d807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe 9bdc06a7 c19bf174 e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da 983e5152 a831c66d b00327c8 bf597fc7 c6e00bf3 d5a79147 06ca6351 14292967 27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85 a2bfe8a1 a81a664b c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070 19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3 748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2'.split(' ').map((hex) => parseInt(hex, 16)))
const rotr = (x, n) => (x >>> n) | (x << (32 - n))

/** SHA-256 of a string as hex. Pure JavaScript so the same fingerprint is computed in the server and in the browser. */
export const sha256 = (input) => {
  const bytes = new TextEncoder().encode(input)
  const bitLength = bytes.length * 8
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6)
  padded.set(bytes); padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 4, bitLength >>> 0); view.setUint32(padded.length - 8, Math.floor(bitLength / 2 ** 32))
  const h = Uint32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  const w = new Uint32Array(64)
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh
  }
  return [...h].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('')
}

/**
 * Ownership. `orgs` maps an organization id to its parent id (the institution has none). An institution-owned asset is
 * usable by every descendant; any other asset is usable by its owner and its descendants only when it is shared with the
 * user's organization or an ancestor of it.
 */
export const ancestorsOf = (orgs, orgId) => {
  const chain = []
  for (let id = orgId, guard = 0; id && guard < 20; id = orgs[id], guard++) chain.push(id)
  return chain
}
export const rootOf = (orgs) => Object.keys(orgs).find((id) => !orgs[id])
export const canUseAsset = (asset, orgId, orgs) => {
  if (!asset || !Object.hasOwn(orgs, orgId)) return false
  const chain = ancestorsOf(orgs, orgId)
  return chain.includes(asset.ownerOrg) || (asset.sharedWith ?? []).some((id) => chain.includes(id))
}

/** Approved, inside its validity window and owned or shared for the organization. Returns a reason code, or null when usable. */
const assetProblem = (asset, orgId, orgs, now, kind) => {
  if (!asset) return `${kind}_UNKNOWN`
  if (asset.status !== 'approved') return `${kind}_NOT_APPROVED`
  if ((asset.validFrom && time(asset.validFrom) > now) || (asset.validUntil && time(asset.validUntil) <= now)) return `${kind}_EXPIRED`
  if (!canUseAsset(asset, orgId, orgs)) return `${kind}_NOT_AUTHORIZED`
  return null
}

const bytesOk = (asset, rule) => !rule.maxBytes || asset.sizeBytes <= rule.maxBytes

/**
 * Whether one media asset can be sent on a channel: kind, format, size, aspect ratio, length and the accessibility
 * metadata the channel requires. Returns problem codes; an empty list means it can.
 */
export const mediaProblems = (asset, channel) => {
  const rule = CHANNEL_PROFILES[channel]?.media[asset.kind]
  if (!rule) return ['MEDIA_KIND_NOT_ALLOWED']
  const found = []
  if (!rule.formats.includes(text(asset.format).toLowerCase())) found.push('MEDIA_FORMAT_NOT_ALLOWED')
  if (!bytesOk(asset, rule)) found.push('MEDIA_TOO_LARGE')
  if (rule.aspect && asset.widthPx > 0 && asset.heightPx > 0) {
    const ratio = asset.widthPx / asset.heightPx
    if (ratio < rule.aspect[0] || ratio > rule.aspect[1]) found.push('MEDIA_ASPECT_NOT_ALLOWED')
  }
  if (rule.seconds && !(asset.durationSec >= rule.seconds[0] && asset.durationSec <= rule.seconds[1])) found.push('MEDIA_DURATION_NOT_ALLOWED')
  for (const field of rule.requires ?? []) if (!text(asset[field])) found.push(`MEDIA_${field.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}_REQUIRED`)
  return found
}

const publishedCohortProblem = (cohort) => {
  if (!cohort) return 'COHORT_REQUIRED'
  if (!cohort.id || !Number.isInteger(cohort.version) || !cohort.publishedAt) return 'COHORT_NOT_PUBLISHED'
  return null
}

/** The immutable reference to the cohort as published; the freeze record stores this, never the live cohort. */
export const cohortSnapshotOf = (cohort) => Object.freeze({
  cohortId: cohort.id, version: cohort.version, snapshotId: `${cohort.id}@v${cohort.version}`,
  count: cohort.count, domain: cohort.domain, publishedAt: cohort.publishedAt, asOf: cohort.freshness?.asOf ?? cohort.publishedAt,
})

/**
 * Compose a package from approved sections and media. `input`: { id, orgId, author, cohort, peopleTypes, channels,
 * sectionIds (in order), mediaByChannel: { channel: [assetId] }, requiredSectionIds }. `registry`: { sections, media, orgs }.
 * Returns { ok, problems } or { ok, package } where package is the frozen record, per-channel variants included.
 * Nothing is partly built: one problem anywhere means no package.
 */
export const composePackage = (input, registry, now = Date.now()) => {
  const problems = []
  const add = (code, detail = {}) => problems.push({ code, ...detail })
  const channels = [...new Set(input.channels ?? [])]
  if (!text(input.orgId) || !Object.hasOwn(registry.orgs, input.orgId)) add('ORG_UNKNOWN')
  if (!text(input.author)) add('AUTHOR_REQUIRED')
  if (!channels.length || channels.some((channel) => !CHANNEL_PROFILES[channel])) add('CHANNEL_INVALID')
  const cohortProblem = publishedCohortProblem(input.cohort)
  if (cohortProblem) add(cohortProblem)
  const peopleTypes = [...new Set(input.peopleTypes?.length ? input.peopleTypes : [input.cohort?.domain].filter(Boolean))]
  if (input.cohort?.domain && !peopleTypes.every((type) => type === input.cohort.domain)) add('COHORT_PEOPLE_TYPE_MISMATCH')
  const sectionIds = input.sectionIds ?? []
  if (!sectionIds.length) add('SECTION_REQUIRED')
  for (const required of input.requiredSectionIds ?? []) if (!sectionIds.includes(required)) add('SECTION_REQUIRED_MISSING', { id: required })
  const sections = []
  for (const id of sectionIds) {
    const section = registry.sections[id]
    const code = assetProblem(section, input.orgId, registry.orgs, now, 'SECTION')
    if (code) add(code, { id }); else sections.push(section)
  }
  const media = []
  for (const channel of channels) for (const id of input.mediaByChannel?.[channel] ?? []) {
    const asset = registry.media[id]
    const code = assetProblem(asset, input.orgId, registry.orgs, now, 'MEDIA')
    if (code) { add(code, { id, channel }); continue }
    for (const found of mediaProblems(asset, channel)) add(found, { id, channel })
    media.push({ channel, asset })
  }
  const variants = {}
  for (const channel of channels) {
    const body = sections.map((section) => text(section.text[channel] ?? section.text.default)).filter(Boolean).join(channel === 'email' ? '\n\n' : ' ')
    if (!body && sections.length) add('CHANNEL_TEXT_MISSING', { channel })
    if (CHANNEL_PROFILES[channel] && body.length > CHANNEL_PROFILES[channel].maxTextChars) add('CHANNEL_TEXT_TOO_LONG', { channel })
    variants[channel] = { channel, body, media: media.filter((item) => item.channel === channel).map(({ asset }) => ({ id: asset.id, version: asset.version, kind: asset.kind, altText: asset.altText ?? '', transcriptRef: asset.transcriptRef ?? '' })) }
  }
  if (problems.length) return { ok: false, problems }
  const content = {
    id: text(input.id), version: input.version ?? 1, orgId: input.orgId, orgChain: ancestorsOf(registry.orgs, input.orgId), author: input.author, channels, peopleTypes,
    cohort: cohortSnapshotOf(input.cohort),
    sections: sections.map((section) => ({ id: section.id, version: section.version, ownerOrg: section.ownerOrg })),
    media: media.map(({ channel, asset }) => ({ id: asset.id, version: asset.version, channel, ownerOrg: asset.ownerOrg })),
    variants,
    lineage: input.lineage ? { sourceId: input.lineage.sourceId, sourceVersion: input.lineage.sourceVersion, sourceHash: input.lineage.sourceHash } : null,
  }
  return { ok: true, package: deepFreeze({ ...content, contentHash: sha256(canonical(content)), frozenAt: new Date(now).toISOString() }) }
}

const deepFreeze = (value) => {
  if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value) }
  return value
}

/** The package's content without the freeze fields, as it is hashed. */
const contentOf = (pkg) => { const { contentHash, frozenAt, ...content } = pkg; return content }
export const verifyPackage = (pkg) => sha256(canonical(contentOf(pkg))) === pkg.contentHash

/**
 * Organizations whose approval a package needs: its own, and each organization that owns an asset in it and is not one of
 * the author's ancestors. An ancestor's asset (the institution's, for a department) was approved where it was made.
 */
export const requiredApproverOrgs = (pkg) => [...new Set([pkg.orgId, ...[...pkg.sections, ...pkg.media].map((item) => item.ownerOrg).filter((owner) => !pkg.orgChain.includes(owner))])]

/** A restricted campaign has more than one organization, more than one people type or a public channel. */
export const isRestricted = (pkg) => requiredApproverOrgs(pkg).length > 1 || pkg.peopleTypes.length > 1 || pkg.channels.includes('instagram')

/** Channels that reach the public, or many people at once, carry more risk than a direct message to one person. */
export const CHANNEL_RISK = Object.freeze({ email: 'medium', sms: 'medium', instagram: 'high' })
const RISK_ORDER = Object.freeze(['low', 'medium', 'high'])

/**
 * Who must review a package, and why, computed before it can be submitted. Every required organization reviews (all of
 * them, not a quorum: the 8.52.4 default). Independent review is required whenever the package is restricted, the
 * channel risk is high, or it reaches more than one people type; a low-risk package from one organization to one people
 * type does not need a reviewer other than the author's own organization.
 */
export const routeApproval = (pkg) => {
  const orgs = requiredApproverOrgs(pkg)
  const risk = pkg.channels.reduce((worst, channel) => (RISK_ORDER.indexOf(CHANNEL_RISK[channel]) > RISK_ORDER.indexOf(worst) ? CHANNEL_RISK[channel] : worst), 'low')
  const reasons = []
  if (orgs.length > 1) reasons.push('OWNERSHIP_SPANS_ORGS')
  if (pkg.peopleTypes.length > 1) reasons.push('MULTIPLE_PEOPLE_TYPES')
  if (risk === 'high') reasons.push('HIGH_RISK_CHANNEL')
  return { packageId: pkg.id, version: pkg.version, contentHash: pkg.contentHash, orgs, risk, independentReview: reasons.length > 0, reasons, ttlHours: APPROVAL_TTL_HOURS }
}

/**
 * Record one decision on the frozen package, approve or reject. A rationale is always required: it is the audit record.
 * An approver who authored the package may decide only when no independent review is required. The content must still
 * match its fingerprint, the reviewer's organization must be one the package needs, and an organization already holding a
 * live approval cannot approve twice.
 */
export const decidePackage = (pkg, decisions, { reviewer, orgId, decision, rationale }, now = Date.now()) => {
  if (!['approve', 'reject'].includes(decision)) return { ok: false, code: 'DECISION_INVALID' }
  if (!verifyPackage(pkg)) return { ok: false, code: 'PACKAGE_CHANGED' }
  if (!text(reviewer)) return { ok: false, code: 'REVIEWER_REQUIRED' }
  if (!text(rationale)) return { ok: false, code: 'RATIONALE_REQUIRED' }
  const route = routeApproval(pkg)
  if (reviewer === pkg.author && route.independentReview) return { ok: false, code: 'SEPARATION_OF_DUTIES' }
  if (!route.orgs.includes(orgId)) return { ok: false, code: 'APPROVER_ORG_NOT_REQUIRED' }
  if (decision === 'approve' && decisions.some((item) => item.decision === 'approve' && item.orgId === orgId && item.contentHash === pkg.contentHash && time(item.expiresAt) > now)) return { ok: false, code: 'ALREADY_APPROVED' }
  const record = {
    reviewer, orgId, decision, rationale: text(rationale), packageId: pkg.id, version: pkg.version, contentHash: pkg.contentHash,
    decidedAt: new Date(now).toISOString(), ...(decision === 'approve' ? { expiresAt: new Date(now + APPROVAL_TTL_HOURS * 3_600_000).toISOString() } : {}),
  }
  return { ok: true, decisions: [...decisions, record], record }
}

/** The first approval API kept for the 8.52.3 callers: an approval with a rationale. */
export const approvePackage = (pkg, approvals, { approver, orgId, rationale = 'Approved' }, now = Date.now()) => {
  const result = decidePackage(pkg, approvals, { reviewer: approver, orgId, decision: 'approve', rationale }, now)
  return result.ok ? { ok: true, approvals: result.decisions, approval: { ...result.record, approver, approvedAt: result.record.decidedAt } } : result
}

/**
 * Where a package stands: `draft` (nobody has decided), `in-review`, `rejected` (a live rejection for this content),
 * `approved` (every required organization holds a live approval for this exact content) or `expired` (every
 * organization approved but at least one approval has lapsed). Decisions on other content never count.
 */
export const approvalState = (pkg, decisions, now = Date.now()) => {
  const mine = decisions.filter((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash)
  if (mine.some((item) => item.decision === 'reject')) return 'rejected'
  const orgs = requiredApproverOrgs(pkg)
  const approved = orgs.filter((orgId) => mine.some((item) => item.decision === 'approve' && item.orgId === orgId))
  if (!mine.length) return decisions.some((item) => item.packageId === pkg.id) ? 'invalidated' : 'draft'
  if (approved.length < orgs.length) return 'in-review'
  return orgs.every((orgId) => mine.some((item) => item.decision === 'approve' && item.orgId === orgId && time(item.expiresAt) > now)) ? 'approved' : 'expired'
}

const inputOf = (pkg) => ({
  id: pkg.id, version: pkg.version, orgId: pkg.orgId, author: pkg.author, peopleTypes: pkg.peopleTypes, channels: pkg.channels, lineage: pkg.lineage,
  cohort: { id: pkg.cohort.cohortId, version: pkg.cohort.version, count: pkg.cohort.count, domain: pkg.cohort.domain, publishedAt: pkg.cohort.publishedAt, freshness: { asOf: pkg.cohort.asOf } },
  sectionIds: pkg.sections.map((item) => item.id),
  mediaByChannel: pkg.channels.reduce((map, channel) => ({ ...map, [channel]: pkg.media.filter((item) => item.channel === channel).map((item) => item.id) }), {}),
})

/**
 * Change a frozen package. The result is the next version, composed and checked again from scratch, and every decision
 * given to an earlier version stops counting: a changed section, media item, channel or cohort needs approval again.
 * `changes` may replace channels, sectionIds, mediaByChannel, cohort and peopleTypes. Returns what changed.
 */
export const revisePackage = (pkg, decisions, changes, registry, now = Date.now()) => {
  const next = composePackage({ ...inputOf(pkg), ...changes, version: pkg.version + 1 }, registry, now)
  if (!next.ok) return next
  const changed = []
  if (canonical(next.package.sections) !== canonical(pkg.sections)) changed.push('sections')
  if (canonical(next.package.media) !== canonical(pkg.media)) changed.push('media')
  if (canonical(next.package.channels) !== canonical(pkg.channels)) changed.push('channels')
  if (canonical(next.package.cohort) !== canonical(pkg.cohort)) changed.push('cohort')
  if (!changed.length) return { ok: false, problems: [{ code: 'NO_CHANGE' }] }
  const invalidated = decisions.filter((item) => item.packageId === pkg.id && item.decision === 'approve' && time(item.expiresAt) > now).length
  return { ok: true, package: next.package, changed, invalidatedApprovals: invalidated, supersedes: { version: pkg.version, contentHash: pkg.contentHash } }
}

/** One line per decision, oldest first: who, what they decided, why, when, and on which exact content. */
export const auditTrail = (pkg, decisions) => decisions
  .filter((item) => item.packageId === pkg.id)
  .map((item) => ({ reviewer: item.reviewer, orgId: item.orgId, decision: item.decision, rationale: item.rationale, at: item.decidedAt, version: item.version, onCurrentContent: item.contentHash === pkg.contentHash }))
  .sort((a, b) => a.at.localeCompare(b.at))

/**
 * Whether a send may go ahead now. Blocks on changed content, a stale cohort snapshot, a missing or expired approval
 * from any required organization, and an approval that was given to a different version of the content.
 */
export const sendGate = (pkg, approvals, now = Date.now()) => {
  const problems = []
  if (!verifyPackage(pkg)) problems.push({ code: 'PACKAGE_CHANGED' })
  if (hours(now - time(pkg.cohort.asOf)) > SNAPSHOT_MAX_AGE_HOURS) problems.push({ code: 'COHORT_SNAPSHOT_STALE' })
  for (const orgId of requiredApproverOrgs(pkg)) {
    if (approvals.some((item) => item.decision === 'reject' && item.packageId === pkg.id && item.contentHash === pkg.contentHash && item.orgId === orgId)) { problems.push({ code: 'APPROVAL_REJECTED', orgId }); continue }
    const given = approvals.filter((item) => item.orgId === orgId && item.packageId === pkg.id && item.decision !== 'reject')
    if (!given.length) { problems.push({ code: 'APPROVAL_MISSING', orgId }); continue }
    const current = given.filter((item) => item.contentHash === pkg.contentHash)
    if (!current.length) problems.push({ code: 'APPROVAL_FOR_OTHER_CONTENT', orgId })
    else if (!current.some((item) => time(item.expiresAt) > now)) problems.push({ code: 'APPROVAL_EXPIRED', orgId })
  }
  return { ok: problems.length === 0, problems }
}

/** Everything needed to reconstruct a send: the package version, each section and media version, approvers and the cohort snapshot. */
export const reconstructSend = (pkg, approvals) => ({
  packageId: pkg.id, version: pkg.version, contentHash: pkg.contentHash, frozenAt: pkg.frozenAt, author: pkg.author, orgId: pkg.orgId,
  cohort: { ...pkg.cohort }, channels: [...pkg.channels],
  sections: pkg.sections.map((item) => ({ ...item })), media: pkg.media.map((item) => ({ ...item })),
  approvers: approvals.filter((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash && item.decision !== 'reject').map(({ reviewer, approver, orgId, decidedAt, approvedAt, expiresAt, rationale }) => ({ approver: reviewer ?? approver, orgId, approvedAt: decidedAt ?? approvedAt, expiresAt, rationale })),
  intact: verifyPackage(pkg),
})
