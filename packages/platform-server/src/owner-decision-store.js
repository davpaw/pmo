import { createHash, randomUUID } from 'node:crypto'
import { canonicalJson } from '@highered/demo-state'
import { versionAsOf, versionChange } from '../../../src/contracts/entity-design.js'

const clone = (value) => structuredClone(value)
const digest = (value) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export const ownerFailure = (code, errors = []) => { throw Object.assign(new Error(code), { code, errors }) }
const object = (value) => value && typeof value === 'object' && !Array.isArray(value)
const rowId = (row) => row.id || row.studentId
const day = (at) => String(at).slice(0, 10)
const ENVELOPE_KEYS = ['internalId', 'version', 'lifecycle', 'createdAt', 'updatedAt', 'effectiveFrom', 'effectiveTo', 'sourceSystem', 'sourceRecordId', 'loadId', 'supersedes']
const envelopeOf = (version) => Object.fromEntries(ENVELOPE_KEYS.map((name) => [name, version[name] ?? null]))
const isVersion = (entry) => object(entry) && typeof entry.lifecycle === 'string' && Number.isInteger(entry.version)
// A row with no recorded start (it came from the published data, or from an overlay written before versions were kept) starts at the epoch.
const UNKNOWN_START = '1970-01-01'
export const OWNER_SOURCES = Object.freeze({ published: 'published', legacy: 'legacy-owner-overlay' })

/**
 * Overlay rows are versioned (step 3.9.9, the entity design standard's record envelope). `tables` still holds the CURRENT
 * rows exactly as before, so every reader sees what it always saw. `envelope` is added beside it:
 *
 *   envelope: { format: 1, records: { [table]: { [rowId]: <envelope of the current version> } },
 *               history: { [table]: { [rowId]: [<superseded versions, with their values>, ...] } } }
 *
 * A change adds a version and keeps the one it replaces, including the published row an overlay first replaces. A row with
 * no envelope (an overlay written before this step, or a row still only in the published data) reads as version 1.
 * Each decision names the versions it moved in `versions`. History is not compacted: nothing here drops a prior version.
 */

const validEnvelope = (held) => {
  const env = held.envelope
  if (!object(env) || env.format !== 1 || !object(env.records) || !object(env.history)) return false
  for (const [name, records] of Object.entries(env.records)) {
    if (!object(records) || !Array.isArray(held.tables[name])) return false
    const ids = new Set(held.tables[name].map(rowId))
    for (const [id, version] of Object.entries(records)) if (!ids.has(id) || !isVersion(version) || version.lifecycle !== 'active') return false
  }
  for (const lists of Object.values(env.history)) {
    if (!object(lists)) return false
    for (const list of Object.values(lists)) if (!Array.isArray(list) || !list.every((entry) => isVersion(entry) && object(entry.values))) return false
  }
  return true
}

/** Storage mechanism only. The injected domain owns schemas, intake, decisions and table changes. */
export const createOwnerDecisionStore = ({ storage, owner, workspace, units, source = () => ({}), failed = () => false, now = () => new Date().toISOString(), newId = () => randomUUID() }) => {
  const key = `owner-${owner}-v1`
  const load = () => {
    const raw = storage.getItem(key)
    if (failed()) ownerFailure('OWNER_STORAGE_UNAVAILABLE')
    if (raw == null) return { version: 1, owner, tables: {}, decisions: [] }
    let held
    try { held = JSON.parse(raw) } catch { ownerFailure('OWNER_STORE_CORRUPT') }
    if (!object(held) || held.version !== 1 || held.owner !== owner || !object(held.tables) || !Array.isArray(held.decisions)
      || Object.values(held.tables).some((rows) => !Array.isArray(rows))
      || held.decisions.some((item) => !item?.id || !item.fingerprint || item.owner !== owner || item.workspace !== workspace || !object(item.result))
      || new Set(held.decisions.map((item) => item.id)).size !== held.decisions.length) ownerFailure('OWNER_STORE_CORRUPT')
    const { checksum, ...content } = held
    if (checksum !== digest(content) || Object.values(held.tables).some((rows) => rows.some((row) => !object(row) || !rowId(row)) || new Set(rows.map(rowId)).size !== rows.length)) ownerFailure('OWNER_STORE_CORRUPT')
    if (held.envelope !== undefined && !validEnvelope(held)) ownerFailure('OWNER_STORE_CORRUPT')
    return held
  }
  load() // Fail closed at startup, not on the first sensitive write.
  const tables = (held = load()) => {
    const published = source() || {}
    // Stable row overlays, not mutation of an imported snapshot. Republishing cannot resurrect an owner revocation.
    const next = clone(published)
    for (const [name, rows] of Object.entries(held.tables)) {
      const merged = new Map((next[name] || []).map((row) => [rowId(row), row]))
      for (const row of rows) merged.set(rowId(row), clone(row))
      next[name] = [...merged.values()]
    }
    return next
  }
  /** The current version of a row as it reads now (envelope and values), or null. Rows with no envelope read as version 1. */
  const currentOf = (held, name, id, merged = tables(held)) => {
    const values = merged[name]?.find((row) => rowId(row) === id)
    if (!values) return null
    const recorded = held.envelope?.records?.[name]?.[id]
    if (recorded) return { ...recorded, values: clone(values) }
    const inOverlay = held.tables[name]?.some((row) => rowId(row) === id)
    return { internalId: null, version: 1, lifecycle: 'active', createdAt: null, updatedAt: null, effectiveFrom: UNKNOWN_START, effectiveTo: null,
      sourceSystem: inOverlay ? OWNER_SOURCES.legacy : OWNER_SOURCES.published, sourceRecordId: String(id), loadId: null, supersedes: null, values: clone(values) }
  }
  const versionsOf = (name, id) => {
    const held = load()
    const current = currentOf(held, name, String(id))
    return clone([...(held.envelope?.history?.[name]?.[id] || []), ...(current ? [current] : [])])
  }
  const guard = ({ proposal, step, actor, grant }, unit) => {
    if (proposal?.status !== 'approved' || !proposal.steps?.includes(step) || !grant?.workUnitIds?.includes(step.workUnitId)
      || !grant.workspaceIds?.includes(workspace) || grant.proposalId !== proposal.id || !Number.isFinite(Date.parse(grant.expiresAt)) || Date.parse(grant.expiresAt) <= Date.parse(now())) ownerFailure('NOT_APPROVED')
    if (actor?.kind !== 'person' || !actor.id || !actor.roles?.includes(unit.role)) ownerFailure('OWNER_ROLE_REQUIRED')
    const subject = proposal.intent?.subject?.id
    if (!subject || !proposal.decision?.policyVersions?.length || proposal.decision.policyVersions.some((item) => !(item?.id || item?.policyId) || !Number.isInteger(item.version) || item.version < 1)) ownerFailure('OWNER_CONTEXT_REQUIRED')
    if (!proposal.facts?.requestedBy?.id) ownerFailure('OWNER_CONTEXT_REQUIRED')
    if (unit.selfService && (subject !== actor.id || proposal.facts.requestedBy.id !== actor.id)) ownerFailure('SELF_SERVICE_SUBJECT_REQUIRED')
    if (!unit.selfService && !unit.id.endsWith('.case-consent') && (proposal.facts?.requestedBy?.id === actor.id || proposal.approvals?.some((approval) => approval.actorId === proposal.facts?.requestedBy?.id))) ownerFailure('SELF_APPROVAL')
    if (!unit.selfService && !unit.id.endsWith('.case-consent') && (!grant.approvedBy?.includes(actor.id) || !proposal.approvals?.some((approval) => approval.actorId === actor.id && approval.role === unit.role))) ownerFailure('OWNER_APPROVAL_REQUIRED')
  }
  const execute = (call, decide) => {
    const unit = units.find((entry) => entry.id === call.step?.workUnitId)
    if (!unit) ownerFailure('WORK_UNIT_MISMATCH')
    guard(call, unit)
    const payload = call.step.payload || {}
    if (!object(payload) || JSON.stringify(payload).length > 16000) ownerFailure('OWNER_INPUT_INVALID')
    for (const [name, value] of Object.entries(payload)) if ((/Id$/.test(name) || ['id', 'a', 'b', 'scope', 'targetKind'].includes(name)) && (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:@+/-]{0,127}$/.test(value))) ownerFailure('OWNER_INPUT_INVALID')
    if (unit.id.endsWith('.record-intake') && (typeof payload.evidenceRef !== 'string' || !payload.evidenceRef.trim() || payload.evidenceRef.length > 200)) ownerFailure('INTAKE_EVIDENCE_REQUIRED')
    const run = () => {
      const held = load()
      const index = call.proposal.steps.indexOf(call.step)
      const id = `${call.proposal.id}.${index}`
      const fingerprint = digest({ unit: unit.id, subject: call.proposal.intent.subject.id, payload: call.step.payload || {}, policyVersions: call.proposal.decision.policyVersions })
      const existing = held.decisions.find((item) => item.id === id)
      if (existing) {
        if (existing.fingerprint !== fingerprint) ownerFailure('OWNER_REPLAY_CONFLICT')
        return { recordId: id, status: 'recorded', workUnitId: unit.id, ownerDecision: existing.kind ? { owner, id } : null, recovered: true }
      }
      const at = now()
      const current = tables(held)
      const answer = decide({ tables: current, payload: clone(call.step.payload || {}), subject: call.proposal.intent.subject.id, actor: clone(call.actor), proposal: call.proposal, at })
      if (answer?.result?.ok !== true || !object(answer.tables)) ownerFailure('OWNER_DECISION_REFUSED', answer?.errors)
      const overlays = clone(held.tables)
      const envelope = clone(held.envelope || { format: 1, records: {}, history: {} })
      const moved = []
      for (const [name, rows] of Object.entries(answer.tables)) {
        if (!Array.isArray(rows) || rows.some((row) => !object(row) || !rowId(row)) || new Set(rows.map(rowId)).size !== rows.length) ownerFailure('OWNER_TABLE_INVALID')
        const before = new Map((current[name] || []).map((row) => [rowId(row), row]))
        const changed = new Map((overlays[name] || []).map((row) => [rowId(row), row]))
        for (const row of rows) {
          const idOfRow = rowId(row)
          if (before.has(idOfRow) && canonicalJson(before.get(idOfRow)) === canonicalJson(row)) continue
          const base = currentOf(held, name, idOfRow, current)
          const records = (envelope.records[name] ||= {})
          const history = (envelope.history[name] ||= {})
          if (base) {
            const { superseded, next } = versionChange(base, { values: clone(row) }, { newId: newId(), at, effectiveFrom: day(at), sourceSystem: `owner-decision:${owner}`, loadId: id })
            history[idOfRow] = [...(history[idOfRow] || []), superseded]
            records[idOfRow] = envelopeOf(next)
            moved.push({ table: name, rowId: idOfRow, fromVersion: superseded.version, toVersion: next.version, fromInternalId: superseded.internalId, toInternalId: next.internalId })
          } else {
            const earlier = (history[idOfRow] || []).filter(isVersion).at(-1) || null
            const created = { internalId: newId(), version: earlier ? earlier.version + 1 : 1, lifecycle: 'active', createdAt: at, updatedAt: at, effectiveFrom: day(at), effectiveTo: null,
              sourceSystem: `owner-decision:${owner}`, sourceRecordId: String(idOfRow), loadId: id, supersedes: earlier ? earlier.internalId : null }
            records[idOfRow] = created
            moved.push({ table: name, rowId: idOfRow, fromVersion: null, toVersion: created.version, fromInternalId: null, toInternalId: created.internalId })
          }
          changed.set(idOfRow, clone(row))
        }
        overlays[name] = [...changed.values()]
      }
      const decision = { id, owner, workspace, fingerprint, kind: answer.kind || null, status: 'succeeded', result: clone(answer.result), actor: { kind: 'person', id: call.actor.id }, at,
        causedBy: { proposalId: call.proposal.id }, policyVersions: clone(call.proposal.decision.policyVersions), ...(moved.length ? { versions: moved } : {}) }
      const content = { version: 1, owner, tables: overlays, ...(moved.length || held.envelope ? { envelope } : {}), decisions: [...held.decisions, decision] }
      const next = { ...content, checksum: digest(content) }
      storage.setItem(key, JSON.stringify(next))
      if (failed() || canonicalJson(load()) !== canonicalJson(next)) ownerFailure('OWNER_STORAGE_UNAVAILABLE')
      return { recordId: id, status: 'recorded', workUnitId: unit.id, ownerDecision: decision.kind ? { owner, id } : null }
    }
    return storage.withLock ? storage.withLock(key, run) : run()
  }
  return Object.freeze({
    execute, tables,
    revision: value => digest(value),
    /** The current version of a row, with its envelope and values, or null. */
    current: (name, id) => clone(currentOf(load(), name, String(id))),
    /** Every version of a row, oldest first, current last. */
    history: versionsOf,
    /** The version that applied on a date (YYYY-MM-DD), or null. */
    asOf: (name, id, date) => versionAsOf(versionsOf(name, id), date),
    /** The evidence references this owner's own executions produced that start with a prefix, oldest first. Used to check a claim against the owner, never to widen what a person can read. */
    evidenceRefs: (prefix) => load().decisions.filter((item) => item.status === 'succeeded' && typeof item.result?.evidenceRef === 'string' && item.result.evidenceRef.startsWith(prefix)).map((item) => item.result.evidenceRef),
    read: (id) => clone(load().decisions.find((item) => item.id === id) || null), pending: () => load().decisions.filter((item) => item.kind).map((item) => item.id),
  })
}