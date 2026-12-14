import { approvalState, canonical, composePackage, requiredApproverOrgs } from './campaign-package.js'

/**
 * Reusable campaign package library (step 8.52.6). Prior packages that were approved or sent can be searched, and cloned
 * into a new draft that keeps a link to its source, shows exactly what changed field by field, and goes through
 * composition, review and dispatch again like any new package. A clone never inherits an approval: every clone needs its
 * own review (stricter than the step requires, which only asks for re-approval after a governed change). Free text is not an
 * editable field; text comes from sections.
 */

/** The fields a clone may change. Everything else is refused with a reason. */
export const CLONE_EDITABLE = Object.freeze(['channels', 'sectionIds', 'mediaByChannel', 'cohort', 'peopleTypes'])
export const GOVERNED_FIELDS = Object.freeze(['channels', 'sections', 'media', 'cohort', 'peopleTypes'])
const FREEFORM_FIELDS = Object.freeze(['body', 'text', 'subject', 'caption', 'variants', 'content'])

const MAX_LINEAGE_DEPTH = 20
const same = (a, b) => canonical(a) === canonical(b)

/** Whether a package has been through a send, judged from delivery records for this exact content. */
const sentOf = (pkg, deliveries) => deliveries.some((item) => item.packageId === pkg.id && item.contentHash === pkg.contentHash && ['sent', 'simulated', 'dry-run'].includes(item.status))

/** The library state of a package: `sent`, `approved`, or null when it is not reusable (never approved, declined, changed). */
export const libraryStateOf = (pkg, { decisions = [], deliveries = [] } = {}, now = Date.now()) => {
  if (sentOf(pkg, deliveries)) return 'sent'
  return approvalState(pkg, decisions, now) === 'approved' ? 'approved' : null
}

/**
 * Search the library. Filters are all optional: `channel`, `ownerOrg` (the package's own organization or one that owns
 * content in it), `peopleType`, `state` ('approved' or 'sent') and `query` (matches the id). Only reusable packages appear,
 * newest version of each id, newest first.
 */
export const searchLibrary = (packages, evidence, filters = {}, now = Date.now()) => {
  const latest = new Map()
  for (const pkg of packages) if (!latest.has(pkg.id) || latest.get(pkg.id).version < pkg.version) latest.set(pkg.id, pkg)
  return [...latest.values()]
    .map((pkg) => ({ pkg, state: libraryStateOf(pkg, evidence, now) }))
    .filter(({ pkg, state }) => state
      && (!filters.state || filters.state === state)
      && (!filters.channel || pkg.channels.includes(filters.channel))
      && (!filters.ownerOrg || pkg.orgId === filters.ownerOrg || requiredApproverOrgs(pkg).includes(filters.ownerOrg))
      && (!filters.peopleType || pkg.peopleTypes.includes(filters.peopleType))
      && (!filters.query || pkg.id.toLowerCase().includes(String(filters.query).toLowerCase())))
    .sort((a, b) => b.pkg.frozenAt.localeCompare(a.pkg.frozenAt))
    .map(({ pkg, state }) => ({ id: pkg.id, version: pkg.version, state, channels: [...pkg.channels], orgId: pkg.orgId, peopleTypes: [...pkg.peopleTypes], cohortSnapshotId: pkg.cohort.snapshotId, contentHash: pkg.contentHash, frozenAt: pkg.frozenAt }))
}

const listDiff = (before, after, keyOf) => {
  const b = new Map(before.map((item) => [keyOf(item), item])), a = new Map(after.map((item) => [keyOf(item), item]))
  return {
    added: [...a.keys()].filter((key) => !b.has(key)),
    removed: [...b.keys()].filter((key) => !a.has(key)),
    changed: [...a.keys()].filter((key) => b.has(key) && !same(b.get(key), a.get(key))),
  }
}

/**
 * The field-level difference between a source package and a clone: what was added, removed or changed in each governed
 * field. `governed` lists the fields that changed, and `identical` is true when nothing governed changed.
 */
export const diffPackages = (source, clone) => {
  const fields = {
    channels: listDiff(source.channels.map((id) => ({ id })), clone.channels.map((id) => ({ id })), (item) => item.id),
    sections: listDiff(source.sections, clone.sections, (item) => item.id),
    media: listDiff(source.media, clone.media, (item) => `${item.channel}:${item.id}`),
    cohort: same(source.cohort, clone.cohort) ? { added: [], removed: [], changed: [] } : { added: [], removed: [], changed: [`${source.cohort.snapshotId} to ${clone.cohort.snapshotId}`] },
    peopleTypes: listDiff(source.peopleTypes.map((id) => ({ id })), clone.peopleTypes.map((id) => ({ id })), (item) => item.id),
  }
  const governed = GOVERNED_FIELDS.filter((field) => fields[field].added.length || fields[field].removed.length || fields[field].changed.length)
  return { fields, governed, identical: governed.length === 0 }
}

/**
 * Clone a reusable package into a new draft. `edits` may replace channels, sectionIds, mediaByChannel, cohort and
 * peopleTypes; anything else, and any free-text field, is refused with a reason. Unedited parts carry over from the source
 * (media only for channels that stay). The clone is composed and checked from scratch, so a section that has since expired
 * or an asset that changed is refused with its own reason, and it records its source in `lineage`.
 */
export const clonePackage = (source, evidence, edits, registry, { id, author, orgId = source.orgId, now = Date.now() } = {}) => {
  const state = libraryStateOf(source, evidence, now)
  if (!state) return { ok: false, problems: [{ code: 'CLONE_SOURCE_NOT_REUSABLE' }] }
  const refused = []
  for (const key of Object.keys(edits ?? {})) {
    if (FREEFORM_FIELDS.includes(key)) refused.push({ code: 'CLONE_FREEFORM_TEXT_NOT_ALLOWED', field: key })
    else if (!CLONE_EDITABLE.includes(key)) refused.push({ code: 'CLONE_FIELD_NOT_EDITABLE', field: key })
  }
  if (!id || id === source.id) refused.push({ code: 'CLONE_NEEDS_NEW_ID' })
  if (refused.length) return { ok: false, problems: refused }
  const channels = edits.channels ?? source.channels
  const carriedMedia = source.channels.reduce((map, channel) => ({ ...map, [channel]: source.media.filter((item) => item.channel === channel).map((item) => item.id) }), {})
  const composed = composePackage({
    id, version: 1, orgId, author, peopleTypes: edits.peopleTypes ?? source.peopleTypes, channels,
    cohort: edits.cohort ?? { id: source.cohort.cohortId, version: source.cohort.version, count: source.cohort.count, domain: source.cohort.domain, publishedAt: source.cohort.publishedAt, freshness: { asOf: source.cohort.asOf } },
    sectionIds: edits.sectionIds ?? source.sections.map((item) => item.id),
    mediaByChannel: edits.mediaByChannel ?? Object.fromEntries(channels.map((channel) => [channel, carriedMedia[channel] ?? []])),
    lineage: { sourceId: source.id, sourceVersion: source.version, sourceHash: source.contentHash },
  }, registry, now)
  if (!composed.ok) return composed
  const diff = diffPackages(source, composed.package)
  return { ok: true, package: composed.package, diff, requiresReapproval: true, reapprovalReason: diff.identical ? 'NEW_PACKAGE' : 'GOVERNED_FIELDS_CHANGED' }
}

/**
 * The chain from the first source to this package, oldest first, with each package's send evidence. A source that is not in
 * the list (deleted, or from another library) ends the chain with `missing: true`.
 */
export const lineageOf = (pkg, packages, deliveries = []) => {
  const chain = []
  let current = pkg
  for (let depth = 0; current && depth < MAX_LINEAGE_DEPTH; depth++) {
    chain.unshift({ id: current.id, version: current.version, contentHash: current.contentHash, author: current.author, frozenAt: current.frozenAt, sent: sentOf(current, deliveries), deliveries: deliveries.filter((item) => item.packageId === current.id && item.contentHash === current.contentHash).map((item) => ({ channel: item.channel, status: item.status, at: item.at })) })
    if (!current.lineage) return chain
    const next = packages.find((item) => item.id === current.lineage.sourceId && item.contentHash === current.lineage.sourceHash)
    if (!next) { chain.unshift({ id: current.lineage.sourceId, version: current.lineage.sourceVersion, contentHash: current.lineage.sourceHash, missing: true }); return chain }
    current = next
  }
  return chain
}
