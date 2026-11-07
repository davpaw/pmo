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

/**
 * Card production, from a photo to a card that opens doors. The office moves a card one stage at a time; activation also
 * needs an accepted photo and every required access system in sync, so a card is never live before the doors know it.
 */
export const CARD_STAGES = Object.freeze(['awaiting-photo', 'requested', 'printing', 'ready-for-pickup', 'activated'])
const STAGE_BY_STATUS = Object.freeze({ 'photo-pending': 'awaiting-photo', 'replacement-pending': 'requested', 'ready-for-issue': 'ready-for-pickup', active: 'activated' })
const NEXT_STAGE = Object.freeze({ 'awaiting-photo': 'requested', requested: 'printing', printing: 'ready-for-pickup', 'ready-for-pickup': 'activated' })
const STAGE_EVENT = Object.freeze({ requested: 'requested', printing: 'printed', 'ready-for-pickup': 'ready', activated: 'activated' })

/** Where a credential stands in production; a suspended or unknown card is outside the line. */
export const cardStage = (row) => row?.productionStage || (row?.status === 'printing' ? 'printing' : STAGE_BY_STATUS[row?.status]) || null

export const advanceCard = (row, { to, at, by, rule = DEFAULT_ISSUE_RULE } = {}) => {
  const errors = []
  const stage = cardStage(row)
  if (!stage) errors.push('This card is not in production.')
  else if (NEXT_STAGE[stage] !== to) errors.push(`A card at ${stage} moves to ${NEXT_STAGE[stage] ?? 'nothing further'}, not ${to}.`)
  if (!Number.isFinite(Date.parse(at))) errors.push('A step has a date.')
  if (!by) errors.push('Name who moved the card.')
  if (!errors.length && to === 'requested' && row.photoStatus !== 'accepted') errors.push('A card is requested once the photo is accepted.')
  if (!errors.length && to === 'activated') {
    if (row.photoStatus !== 'accepted') errors.push('Activation needs an accepted photo.')
    if (!row.accessSystems) errors.push('Access sync is not loaded, so the card cannot be activated yet.')
    else {
      const behind = rule.requiredSystems.filter((system) => row.accessSystems.find((entry) => entry.system === system)?.sync !== 'ok')
      if (behind.length) errors.push(`These systems are not in sync yet: ${behind.join(', ')}.`)
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, event: Object.freeze({ studentId: row.studentId, kind: STAGE_EVENT[to], at, by }) }
}

/** Counts of cards by stage for the office; a small group is a floor. */
export const productionQueue = (service = createStudentIdService()) => {
  const counts = {}
  for (const row of service.tables.credentials) {
    const stage = cardStage(row)
    if (stage) counts[stage] = (counts[stage] || 0) + 1
  }
  return Object.fromEntries(CARD_STAGES.map((stage) => [stage, mask(counts[stage] || 0)]))
}

const DAY = 86400000
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null
}

/**
 * The events a credential's own timestamps imply. A published credential carries when the card was issued and last
 * synchronised, which is enough to measure how long a card waited for its first sync; nothing is invented for a card
 * that carries neither.
 */
export const eventsFromCredentials = (rows) => rows.flatMap((row) => [
  ...(row.productionHistory || []).map(({ studentId, kind, at }) => ({ studentId, kind, at })),
  ...(row.issuedAt && !row.productionHistory?.some((event) => event.kind === 'activated') ? [{ studentId: row.studentId, kind: 'activated', at: row.issuedAt }] : []),
  ...(row.lastSyncedAt ? [{ studentId: row.studentId, kind: 'synced', at: row.lastSyncedAt }] : []),
])

/** Each measure runs from one event to another for the same student. */
export const WAIT_MEASURES = Object.freeze({
  photo: Object.freeze({ from: 'photo_submitted', to: 'photo_decided' }),
  production: Object.freeze({ from: 'requested', to: 'ready' }),
  pickup: Object.freeze({ from: 'ready', to: 'picked_up' }),
  sync: Object.freeze({ from: 'activated', to: 'synced' }),
})

/**
 * How long people wait, in whole days. Finished waits give a median; waits still open count up to `asOf`. Counts below
 * the small-group floor are masked, and a measure with no events is reported as not recorded, never as zero.
 */
export const waitTimes = (events, asOf) => {
  const now = Date.parse(asOf)
  const result = {}
  for (const [name, { from, to }] of Object.entries(WAIT_MEASURES)) {
    const starts = new Map()
    const ends = new Map()
    for (const event of events) {
      if (event.kind === from) starts.set(event.studentId, Date.parse(event.at))
      if (event.kind === to) ends.set(event.studentId, Date.parse(event.at))
    }
    if (!starts.size) { result[name] = { recorded: false }; continue }
    const done = []
    const open = []
    for (const [studentId, start] of starts) {
      if (ends.has(studentId) && ends.get(studentId) >= start) done.push(Math.floor((ends.get(studentId) - start) / DAY))
      else if (!ends.has(studentId)) open.push(Math.max(0, Math.floor((now - start) / DAY)))
    }
    result[name] = { recorded: true, finished: mask(done.length), medianDays: done.length >= SMALL_ID_COUNT ? median(done) : null, stillWaiting: mask(open.length), oldestWaitingDays: open.length >= SMALL_ID_COUNT ? Math.max(...open) : null }
  }
  return result
}

/** A student reads only their own credential; staff need a stated reason, enforced by the platform. */
export const createIdReadHandlers = (service = createStudentIdService()) => Object.freeze({
  /** The production line and how long people wait; counts and days, no card number or person. */
  'highered.identity.card-production': {
    roles: ['id-office'],
    run: () => ({ stages: CARD_STAGES, queue: productionQueue(service), waits: waitTimes(eventsFromCredentials(service.tables.credentials), service.asOf) }),
  },
  'highered.identity.credential-status': ({ subject }) => {
    const row = service.credential(subject)
    return row ? { found: true, ...credentialView(row) } : { found: false, message: 'No student ID is on file for this person.' }
  },
})
