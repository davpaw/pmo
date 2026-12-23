import { createHash, randomUUID } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { BROWSE_SNAPSHOT_ENTITIES, UNAVAILABLE_REASONS, validateCatalogReleaseBinding } from '../../../src/contracts/catalog-browse.js'

/**
 * The auditable binding between an approved catalog release and the exact published snapshot that browse reads (step 8.83.2).
 *
 * A published import dataset alone says only that someone published rows. It does not say which approved catalog release
 * those rows are, and each entity's dataset is mutable: a later publication replaces rows under the same name. So browse
 * reads nothing until a binding exists, and answers only while the binding still describes the data:
 *
 *   authority   the release decision. It is the executed, policy-checked `highered.catalog.release-publication` approval
 *               recorded by the catalog owner (`release-decisions`). A request cannot name an approval it does not have;
 *               its `releaseId` must be the release being bound.
 *   evidence    for courses, sections, terms and programs: dataset version, row count, a SHA-256 over the current rows,
 *               and the published import loads (batch ids) that every current row came from.
 *   binding     the registrar (or an administrator) binds one release decision to that evidence. At most one binding is
 *               approved at a time; binding again supersedes the old one in the same write.
 *   verify      on every browse read, the evidence is recomputed from the live datasets. Any difference (a later
 *               publication, a restored backup, a row loaded outside a published batch), a revoked or superseded binding, a
 *               missing decision, or a staged-but-unpublished catalog batch is a refusal with a reason. The platform does not keep
 *               old rows, so a change is detected and refused rather than served from a retained copy; recovery is to
 *               review the new data and bind again.
 *
 * Audit entries name ids, versions and digests, never row values. Binding lifecycle and each new refusal are recorded.
 */
const KEY = 'catalog-release-bindings-v1'
const BIND_ROLES = Object.freeze(['registrar', 'institution-admin'])
export const CATALOG_BINDING_ROLES = BIND_ROLES

export class BindingError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'BindingError'
    this.code = code
    this.details = details
  }
}

const clip = (value, max = 2000) => String(value ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max)
const stable = (value) => (Array.isArray(value) ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}` : JSON.stringify(value))
const sha = (value) => createHash('sha256').update(typeof value === 'string' ? value : stable(value)).digest('hex')
const copy = (value) => JSON.parse(JSON.stringify(value))

export const createCatalogReleaseBindings = ({ storage, imports, decisions = () => [], audit, now = () => new Date().toISOString(), campusTimeZone = () => null, newId = () => randomUUID() } = {}) => {
  if (!storage?.getItem || !storage?.setItem) throw new TypeError('createCatalogReleaseBindings needs a storage.')
  if (!imports) throw new TypeError('createCatalogReleaseBindings needs the import store.')

  const load = () => {
    const raw = storage.getItem(KEY)
    if (raw === null || raw === undefined) return []
    const rows = JSON.parse(raw)
    if (!Array.isArray(rows) || rows.some((row) => validateCatalogReleaseBinding(row).length)) throw new Error('invalid')
    return rows
  }
  let loadError = null
  let bindings = []
  const reload = () => { try { bindings = load(); loadError = null } catch { bindings = []; loadError = new BindingError('BINDING_STORE_UNREADABLE', 'The record of approved catalog release bindings cannot be read. Restore it from backup before browsing.') } return bindings }
  reload()
  const locked = (work) => (typeof storage.withLock === 'function' ? storage.withLock(KEY, work) : work())
  const persist = (next) => { storage.setItem(KEY, JSON.stringify(next)); bindings = next }
  const record = (type, actor, binding, payload = {}) => audit?.append({
    event: createEvent({ type, entityRefs: [{ type: 'catalog-release-binding', id: binding.id }, { type: 'catalog-release', id: binding.catalogReleaseId }], actor: actor ? { kind: 'person', id: actor.subject ?? actor.id } : { kind: 'system', id: 'catalog-browse' }, at: now(), payload: { releaseDecisionId: binding.releaseDecisionId, snapshotDigest: binding.snapshotDigest, ...payload } }),
  })

  // Digests are recomputed only when a dataset version changes. A version also counts every write, so a stale digest cannot be served.
  const memo = new Map()
  const entityEvidence = (entity) => {
    const version = imports.datasetVersion(entity)
    const held = memo.get(entity)
    if (held && held.version === version) return held.evidence
    const view = imports.versions.view(entity)
    const keys = Object.keys(view.rows).sort()
    const published = new Map(imports.list({ status: 'published', entity }).map((batch) => [batch.id, batch]))
    const loadIds = new Set()
    let unverifiedRows = 0
    for (const key of keys) {
      const loadId = imports.versions.current(entity, key)?.loadId ?? null
      if (loadId && published.has(loadId)) loadIds.add(loadId)
      else unverifiedRows += 1
    }
    const evidence = {
      datasetVersion: view.version, rowCount: keys.length, digest: sha(keys.map((key) => [key, view.rows[key]])),
      loadIds: [...loadIds].sort(), unverifiedRows,
      loads: [...loadIds].sort().map((id) => ({ id, source: published.get(id).source ?? null, publishedBy: published.get(id).publishedBy ?? null, publishedAt: published.get(id).publishedAt ?? null })),
    }
    memo.set(entity, { version, evidence })
    return evidence
  }
  const snapshotEvidence = () => Object.fromEntries(BROWSE_SNAPSHOT_ENTITIES.map((entity) => [entity, entityEvidence(entity)]))
  const digestOf = (evidence) => sha(Object.fromEntries(BROWSE_SNAPSHOT_ENTITIES.map((entity) => [entity, { v: evidence[entity].datasetVersion, n: evidence[entity].rowCount, d: evidence[entity].digest }])))
  const stagedPending = () => BROWSE_SNAPSHOT_ENTITIES.filter((entity) => imports.list({ status: 'staged', entity }).length)

  const decisionFor = (id) => decisions().find((row) => row.id === id && row.collection === 'release-decisions' && row.outcome === 'approved') || null
  const approved = () => bindings.filter((item) => item.status === 'approved').at(-1) || null
  const view = (binding) => copy(binding)

  const refuse = (reason, extra = {}) => ({ ok: false, reason, ...extra })
  let lastRefusal = null
  const noteRefusal = (result) => {
    if (result.ok) { lastRefusal = null; return result }
    const key = `${result.reason}|${result.binding?.id ?? ''}|${result.binding?.snapshotDigest ?? ''}|${result.current ?? ''}`
    if (key !== lastRefusal) {
      lastRefusal = key
      try { record('catalog.browse_refused', null, result.binding ?? { id: 'none', catalogReleaseId: 'none', releaseDecisionId: 'none', snapshotDigest: 'none' }, { reason: result.reason }) } catch { /* the refusal stands even if the ledger cannot be written */ }
    }
    return result
  }

  const api = {
    /** Everything verification and an approver need to see about the data now, as counts, versions and digests. */
    evidence: () => { const evidence = snapshotEvidence(); return { snapshotDigest: digestOf(evidence), entities: evidence, stagedPending: stagedPending() } },

    /**
     * Prove, now, that the approved binding still describes the published data. Returns { ok: true, binding, provenance }
     * or { ok: false, reason } where reason is a key of UNAVAILABLE_REASONS. Browse calls this on every read.
     */
    verify() {
      if (loadError) return noteRefusal(refuse('binding_store_unreadable'))
      const binding = approved()
      const hasCourses = imports.datasetRows('courses').length > 0
      if (!binding) {
        const latest = bindings.at(-1)
        if (latest?.status === 'revoked') return noteRefusal(refuse('binding_revoked', { binding: latest }))
        if (latest?.status === 'superseded') return noteRefusal(refuse('binding_superseded', { binding: latest }))
        if (!hasCourses) return noteRefusal(refuse(imports.list({ status: 'staged', entity: 'courses' }).length ? 'staged_not_published' : 'not_loaded'))
        return noteRefusal(refuse('release_not_bound'))
      }
      const decision = decisionFor(binding.releaseDecisionId)
      if (!decision || decision.payload?.releaseId !== binding.catalogReleaseId) return noteRefusal(refuse('release_decision_missing', { binding }))
      const evidence = snapshotEvidence()
      const changed = BROWSE_SNAPSHOT_ENTITIES.filter((entity) => evidence[entity].datasetVersion !== binding.evidence[entity].datasetVersion)
      if (changed.length) return noteRefusal(refuse('snapshot_changed', { binding, current: digestOf(evidence) }))
      if (BROWSE_SNAPSHOT_ENTITIES.some((entity) => evidence[entity].digest !== binding.evidence[entity].digest || evidence[entity].rowCount !== binding.evidence[entity].rowCount)) return noteRefusal(refuse('snapshot_mismatch', { binding, current: digestOf(evidence) }))
      if (BROWSE_SNAPSHOT_ENTITIES.some((entity) => evidence[entity].unverifiedRows)) return noteRefusal(refuse('provenance_unverifiable', { binding, current: digestOf(evidence) }))
      return noteRefusal({
        ok: true, binding: view(binding),
        provenance: {
          bindingId: binding.id, catalogReleaseId: binding.catalogReleaseId, releaseDecisionId: binding.releaseDecisionId, proposalId: binding.proposalId,
          approvedBy: copy(binding.approvedBy), snapshotDigest: binding.snapshotDigest, termCode: binding.termCode ?? null,
          snapshot: Object.fromEntries(BROWSE_SNAPSHOT_ENTITIES.map((entity) => [entity, { datasetVersion: evidence[entity].datasetVersion, rowCount: evidence[entity].rowCount, digest: evidence[entity].digest }])),
          verifiedAt: now(), timeZone: binding.timeZone ?? null,
        },
      })
    },

    /** Bind one approved release decision to the data published right now. A person only; the decision must already be approved and executed. */
    bind({ actor, catalogReleaseId, releaseDecisionId, termCode, rationale } = {}) {
      if (actor?.kind !== 'person') throw new BindingError('PERSON_REQUIRED', 'A person binds a catalog release; an automated actor cannot.')
      const release = clip(catalogReleaseId, 100), decisionId = clip(releaseDecisionId, 100), why = clip(rationale)
      if (!release || !decisionId) throw new BindingError('BINDING_INVALID', 'Name the catalog release and the recorded release decision.')
      if (!why) throw new BindingError('RATIONALE_REQUIRED', 'Say what you checked before binding the release.')
      return locked(() => {
        reload()
        if (loadError) throw loadError
        const decision = decisionFor(decisionId)
        if (!decision) throw new BindingError('RELEASE_NOT_APPROVED', 'No approved release decision with that id is recorded. A draft or proposed release cannot be bound.')
        if (!Array.isArray(decision.approvedBy) || !decision.approvedBy.length) throw new BindingError('RELEASE_NOT_APPROVED', 'That decision records no approver, so it is not an approval.')
        if (decision.payload?.releaseId !== release) throw new BindingError('RELEASE_DECISION_MISMATCH', 'That decision approved a different catalog release.')
        const pending = stagedPending()
        if (pending.length) throw new BindingError('STAGED_PENDING', 'Catalog data is staged and unpublished; publish or discard it before binding.', { entities: pending })
        const evidence = snapshotEvidence()
        if (!evidence.courses.rowCount) throw new BindingError('NOTHING_PUBLISHED', 'No courses are published, so there is nothing to bind.')
        const unverified = BROWSE_SNAPSHOT_ENTITIES.filter((entity) => evidence[entity].unverifiedRows)
        if (unverified.length) throw new BindingError('PROVENANCE_UNVERIFIABLE', 'Some published rows cannot be traced to a reviewed, published load.', { entities: unverified })
        const term = clip(termCode, 40) || null
        if (term && !imports.datasetRows('terms').some((row) => String(row.term_code) === term)) throw new BindingError('TERM_UNKNOWN', 'That academic period is not published.')
        const at = now()
        const binding = {
          id: `crb-${bindings.length + 1}-${newId().slice(0, 8)}`, status: 'approved', catalogReleaseId: release, releaseDecisionId: decision.id, proposalId: decision.proposalId,
          approvedBy: copy(decision.approvedBy),
          policyVersions: copy(decision.policyVersions || []), termCode: term,
          timeZone: campusTimeZone() ? { zone: campusTimeZone().zone, source: campusTimeZone().source ?? null } : null,
          snapshotDigest: digestOf(evidence),
          evidence: Object.fromEntries(BROWSE_SNAPSHOT_ENTITIES.map((entity) => [entity, { datasetVersion: evidence[entity].datasetVersion, rowCount: evidence[entity].rowCount, digest: evidence[entity].digest, loadIds: evidence[entity].loadIds, loads: evidence[entity].loads }])),
          rationale: why, createdBy: actor.subject ?? actor.id, createdAt: at,
        }
        const problems = validateCatalogReleaseBinding(binding)
        if (problems.length) throw new BindingError('BINDING_INVALID', 'The binding could not be formed from the recorded approval.', { problems })
        const previous = approved()
        const next = bindings.map((item) => (item.id === previous?.id ? { ...item, status: 'superseded', supersededBy: binding.id, supersededAt: at } : item)).concat(binding)
        persist(next)
        record('catalog.release_bound', actor, binding, { supersedes: previous?.id ?? null, entities: Object.fromEntries(BROWSE_SNAPSHOT_ENTITIES.map((entity) => [entity, { datasetVersion: binding.evidence[entity].datasetVersion, rowCount: binding.evidence[entity].rowCount, digest: binding.evidence[entity].digest }])), timeZoneRecorded: Boolean(binding.timeZone) })
        lastRefusal = null
        return view(binding)
      })
    },

    /** Withdraw browse from a release. Immediate: the next read is refused. A new binding is the way back. */
    revoke(id, { actor, rationale } = {}) {
      if (actor?.kind !== 'person') throw new BindingError('PERSON_REQUIRED', 'A person revokes a binding.')
      const why = clip(rationale)
      if (!why) throw new BindingError('RATIONALE_REQUIRED', 'Say why the binding is revoked.')
      return locked(() => {
        reload()
        if (loadError) throw loadError
        const found = bindings.find((item) => item.id === id)
        if (!found) throw new BindingError('NOT_FOUND', 'No such binding.')
        if (found.status !== 'approved') throw new BindingError('NOT_APPROVED', `This binding is ${found.status}; only an approved binding can be revoked.`)
        const at = now()
        const revoked = { ...found, status: 'revoked', revokedBy: actor.subject ?? actor.id, revokedAt: at, revokedReason: why }
        persist(bindings.map((item) => (item.id === id ? revoked : item)))
        record('catalog.release_binding_revoked', actor, revoked, { reason: 'revoked' })
        return view(revoked)
      })
    },

    /**
     * What the registrar's publication limits are measured on when the catalog is the published data and not a demonstration table:
     * staged catalog batches awaiting review are the open conflicts, and the drop is against the courses the approved binding covers.
     */
    publicationFacts() {
      const staged = BROWSE_SNAPSHOT_ENTITIES.reduce((total, entity) => total + imports.list({ status: 'staged', entity }).length, 0)
      const bound = approved()?.evidence.courses.rowCount ?? 0
      const now = imports.datasetRows('courses').length
      return { openConflicts: staged, courseDropPct: bound > 0 ? Math.max(0, (bound - now) / bound * 100) : 0 }
    },
    list: () => bindings.map(view),
    get: (id) => { const found = bindings.find((item) => item.id === id); return found ? view(found) : null },
    current: () => (approved() ? view(approved()) : null),
    unavailableReasons: () => Object.keys(UNAVAILABLE_REASONS),
    reload,
  }
  return api
}
