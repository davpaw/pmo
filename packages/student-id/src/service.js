import { createStudentIdService } from './index.js'

export const ACCESS_SYSTEMS = Object.freeze(['library', 'housing', 'dining', 'recreation'])

/**
 * Which access systems must be in sync before a card counts as ready to issue.
 * The ID office sets it; a card held back by a system outside it is not blocked.
 */
export const DEFAULT_ISSUE_RULE = Object.freeze({ requiredSystems: Object.freeze(['housing', 'dining']) })

export const validateIssueRule = (rule) => {
  const list = rule?.requiredSystems
  if (!Array.isArray(list) || list.length === 0) return ['Name at least one access system that must be in sync.']
  if (list.some((system) => !ACCESS_SYSTEMS.includes(system))) return [`Systems must be among ${ACCESS_SYSTEMS.join(', ')}.`]
  if (new Set(list).size !== list.length) return ['Each system may be named once.']
  return []
}

export const applyIssueRuleChange = (current, patch = {}) => {
  const next = { requiredSystems: Object.freeze([...(patch.requiredSystems ?? current.requiredSystems)]) }
  const errors = validateIssueRule(next)
  return errors.length ? { ok: false, errors } : { ok: true, rule: Object.freeze(next) }
}

export const SMALL_ID_COUNT = 5
const mask = (count) => (count > 0 && count < SMALL_ID_COUNT ? `fewer than ${SMALL_ID_COUNT}` : count)

const wording = Object.freeze({
  ok: 'working',
  pending: 'not working yet; it should start within a day',
  failed: 'not working; the ID office has been told',
})

/** What the holder sees: the card status and what it opens, with only the last four digits of the number. */
export const credentialView = (row) => ({
  status: row.status,
  photoStatus: row.photoStatus,
  cardEnding: row.cardNumber ? row.cardNumber.slice(-4) : null,
  ...(row.issuedAt !== undefined ? { issuedAt: row.issuedAt, lastSyncedAt: row.lastSyncedAt ?? null } : {}),
  ...(row.accessSystems ? {} : { accessNotLoaded: true }),
  access: (row.accessSystems || []).map((entry) => ({ system: entry.system, state: entry.sync === 'ok' ? 'working' : entry.sync, note: wording[entry.sync] || wording.pending })),
})

/** Counts for the office. A card is held when it is ready but a required system is not in sync. */
export const issueReadiness = (service = createStudentIdService(), rule = DEFAULT_ISSUE_RULE) => {
  const rows = service.tables.credentials
  const ready = rows.filter((row) => row.status === 'ready-for-issue' && row.accessSystems)
  const inSync = (row) => rule.requiredSystems.every((system) => row.accessSystems.find((entry) => entry.system === system)?.sync === 'ok')
  const held = ready.filter((row) => !inSync(row))
  const bySystem = {}
  for (const row of service.syncExceptions()) bySystem[row.system] = (bySystem[row.system] || 0) + 1
  return {
    readyToIssue: mask(ready.length - held.length),
    heldBySync: mask(held.length),
    photoRejected: mask(service.photoQueue('rejected').length),
    syncExceptionsBySystem: Object.fromEntries(Object.entries(bySystem).map(([system, count]) => [system, mask(count)])),
    requiredSystems: [...rule.requiredSystems],
    ...(rows.some((row) => !row.accessSystems) ? { syncNotLoaded: mask(rows.filter((row) => row.status === 'ready-for-issue' && !row.accessSystems).length) } : {}),
  }
}

/** A student reads only their own credential; staff need a stated reason, enforced by the platform. */
export const createIdReadHandlers = (service = createStudentIdService()) => Object.freeze({
  'highered.identity.credential-status': ({ subject }) => {
    const row = service.credential(subject)
    return row ? { found: true, ...credentialView(row) } : { found: false, message: 'No student ID is on file for this person.' }
  },
})
