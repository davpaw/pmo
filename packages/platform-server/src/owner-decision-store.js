import { createHash } from 'node:crypto'
import { canonicalJson } from '@highered/demo-state'

const clone = (value) => structuredClone(value)
const digest = (value) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export const ownerFailure = (code, errors = []) => { throw Object.assign(new Error(code), { code, errors }) }
const object = (value) => value && typeof value === 'object' && !Array.isArray(value)
const rowId = (row) => row.id || row.studentId

/** Storage mechanism only. The injected domain owns schemas, intake, decisions and table changes. */
export const createOwnerDecisionStore = ({ storage, owner, workspace, units, source = () => ({}), failed = () => false, now = () => new Date().toISOString() }) => {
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
  const guard = ({ proposal, step, actor, grant }, unit) => {
    if (proposal?.status !== 'approved' || !proposal.steps?.includes(step) || !grant?.workUnitIds?.includes(step.workUnitId)
      || !grant.workspaceIds?.includes(workspace) || grant.proposalId !== proposal.id || !Number.isFinite(Date.parse(grant.expiresAt)) || Date.parse(grant.expiresAt) <= Date.parse(now())) ownerFailure('NOT_APPROVED')
    if (actor?.kind !== 'person' || !actor.id || !actor.roles?.includes(unit.role)) ownerFailure('OWNER_ROLE_REQUIRED')
    const subject = proposal.intent?.subject?.id
    if (!subject || !proposal.decision?.policyVersions?.length || proposal.decision.policyVersions.some((item) => !(item?.id || item?.policyId) || !Number.isInteger(item.version) || item.version < 1)) ownerFailure('OWNER_CONTEXT_REQUIRED')
    if (!proposal.facts?.requestedBy?.id) ownerFailure('OWNER_CONTEXT_REQUIRED')
    if (!unit.id.endsWith('.case-consent') && (proposal.facts?.requestedBy?.id === actor.id || proposal.approvals?.some((approval) => approval.actorId === proposal.facts?.requestedBy?.id))) ownerFailure('SELF_APPROVAL')
    if (!unit.id.endsWith('.case-consent') && (!grant.approvedBy?.includes(actor.id) || !proposal.approvals?.some((approval) => approval.actorId === actor.id && approval.role === unit.role))) ownerFailure('OWNER_APPROVAL_REQUIRED')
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
      for (const [name, rows] of Object.entries(answer.tables)) {
        if (!Array.isArray(rows) || rows.some((row) => !object(row) || !rowId(row)) || new Set(rows.map(rowId)).size !== rows.length) ownerFailure('OWNER_TABLE_INVALID')
        const before = new Map((current[name] || []).map((row) => [rowId(row), row]))
        const changed = new Map((overlays[name] || []).map((row) => [rowId(row), row]))
        for (const row of rows) if (!before.has(rowId(row)) || canonicalJson(before.get(rowId(row))) !== canonicalJson(row)) changed.set(rowId(row), clone(row))
        overlays[name] = [...changed.values()]
      }
      const decision = { id, owner, workspace, fingerprint, kind: answer.kind || null, status: 'succeeded', result: clone(answer.result), actor: { kind: 'person', id: call.actor.id }, at,
        causedBy: { proposalId: call.proposal.id }, policyVersions: clone(call.proposal.decision.policyVersions) }
      const content = { version: 1, owner, tables: overlays, decisions: [...held.decisions, decision] }
      const next = { ...content, checksum: digest(content) }
      storage.setItem(key, JSON.stringify(next))
      if (failed() || canonicalJson(load()) !== canonicalJson(next)) ownerFailure('OWNER_STORAGE_UNAVAILABLE')
      return { recordId: id, status: 'recorded', workUnitId: unit.id, ownerDecision: decision.kind ? { owner, id } : null }
    }
    return storage.withLock ? storage.withLock(key, run) : run()
  }
  return Object.freeze({ execute, tables, read: (id) => clone(load().decisions.find((item) => item.id === id) || null), pending: () => load().decisions.filter((item) => item.kind).map((item) => item.id) })
}