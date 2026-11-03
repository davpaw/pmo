/** Proposed mechanisms, not legal advice or an approved institutional schedule. */
const rule = (id, store, years, action, description) => ({
  id,
  store,
  years,
  action,
  disposal: description,
})
export const RETENTION_SCHEDULE = Object.freeze([
  rule(
    'proposals.terminal',
    'records',
    3,
    'delete',
    'Delete terminal proposal data; preserve its decision events in the ledger.',
  ),
  rule('free-text', 'records', 3, 'redact', 'Erase text and salt; preserve reference and hash.'),
  rule(
    'consent',
    'records',
    7,
    'archive',
    'Keep until a separately reviewed archive procedure is available.',
  ),
  rule(
    'events',
    'ledger',
    7,
    'archive',
    'Keep append-only events; archive requires a separate verified segment procedure.',
  ),
  rule(
    'audit',
    'ledger',
    7,
    'archive',
    'Keep the hash chain intact; never delete or rewrite entries.',
  ),
  ...[
    [
      'free-text.tombstones',
      'records',
      'Keep redaction metadata and digests; never retain the erased text or salt.',
    ],
    ['proposals.active', 'records', 'Keep unresolved proposals.'],
    ['policy.history', 'policy', 'Keep published policy versions to explain past decisions.'],
    [
      'policy.drafts',
      'policy',
      'Keep policy drafts until an institution-approved lifecycle is defined.',
    ],
    ['assignments', 'records', 'Keep assignment and termination evidence.'],
    ['authorizations', 'records', 'Keep proxy grants, expiry and revocation evidence.'],
    [
      'imports',
      'records',
      'Keep staged imports and batch provenance pending institutional classification.',
    ],
    [
      'datasets',
      'records',
      'Keep all published entity datasets pending institutional classification.',
    ],
    ['certificates', 'records', 'Keep issued certificate documents and verification evidence.'],
    ['state.preferences', 'records', 'Keep preferences until the person changes or deletes them.'],
    ['state.tombstones', 'records', 'Keep deletion versions so devices learn of deletion.'],
    [
      'access.sessions',
      'records',
      'Keep session hashes and revocation cutoffs; deletion could reopen access.',
    ],
    ['retention.control', 'records', 'Keep disposal approvals, results and legal holds.'],
    [
      'unknown.storage',
      'records',
      'Keep unclassified stored values; review before adding a disposal rule.',
    ],
  ].map(([id, store, why]) => rule(id, store, null, 'keep', why)),
  {
    ...rule(
      'state.handoffs',
      'records',
      3,
      'delete',
      'Delete the value with a new versioned tombstone; never write content to the ledger.',
    ),
    selfServiceDeletion: false,
  },
])
export const TERMINAL = new Set(['observed', 'rejected', 'expired', 'rolled_back'])
export const RETENTION_RULE_IDS = RETENTION_SCHEDULE.map((r) => r.id)
export class RetentionError extends Error {
  constructor(code, message, status = 409) {
    super(message)
    this.name = 'RetentionError'
    this.code = code
    this.status = status
  }
}
export const validateRetentionSchedule = (schedule) => {
  const errors = []
  if (
    !schedule ||
    schedule.version !== 1 ||
    typeof schedule.id !== 'string' ||
    !schedule.id.trim() ||
    !Number.isInteger(schedule.revision) ||
    schedule.revision < 1
  )
    errors.push('Schedule needs version 1, an id and a positive revision.')
  if (!Array.isArray(schedule?.rules)) return [...errors, 'Schedule rules are required.']
  if (
    schedule.rules.length !== RETENTION_SCHEDULE.length ||
    new Set(schedule.rules.map((r) => r.id)).size !== RETENTION_SCHEDULE.length
  )
    errors.push('Every stored class needs exactly one rule.')
  for (const expected of RETENTION_SCHEDULE) {
    const r = schedule.rules.find((r) => r.id === expected.id)
    if (
      !r ||
      r.store !== expected.store ||
      ![expected.action, 'keep'].includes(r.action) ||
      (r.action === 'keep'
        ? r.years !== null
        : !Number.isInteger(r.years) || r.years < 1 || r.years > 1000) ||
      (r.selfServiceDeletion !== undefined &&
        (r.id !== 'state.handoffs' || typeof r.selfServiceDeletion !== 'boolean'))
    )
      errors.push(
        `Invalid rule for ${expected.id}; append-only and keep-only classes cannot be made deletable.`,
      )
  }
  if (
    schedule.approval &&
    (schedule.approval.authority !== 'registrar' ||
      typeof schedule.approval.by !== 'string' ||
      !schedule.approval.by.trim() ||
      !Number.isFinite(Date.parse(schedule.approval.at)) ||
      !Number.isFinite(Date.parse(schedule.effectiveFrom)))
  )
    errors.push('Approval needs registrar authority, approver, date and effective date.')
  return errors
}
export const scheduleApproved = (schedule, now) =>
  !Array.isArray(schedule) &&
  validateRetentionSchedule(schedule).length === 0 &&
  Boolean(schedule.approval) &&
  Date.parse(schedule.approval.at) <= Date.parse(now) &&
  Date.parse(schedule.effectiveFrom) <= Date.parse(now)
export const heldRecord = (record, holds = []) =>
  holds.some(
    (h) =>
      !h.releasedAt &&
      (!h.ruleId || h.ruleId === record.ruleId) &&
      (!h.recordId || h.recordId === record.id) &&
      (!h.subjectId || record.subjectUnknown || record.subjectIds?.includes(h.subjectId)),
  )
const cutoffFor = (at, years) => {
  const date = new Date(at),
    month = date.getUTCMonth()
  date.setUTCFullYear(date.getUTCFullYear() - years)
  if (date.getUTCMonth() !== month) date.setUTCDate(0)
  return date.getTime()
}
export const recordDue = (record, rule, now) =>
  rule &&
  rule.action !== 'keep' &&
  Number.isFinite(Date.parse(record.at)) &&
  Date.parse(record.at) < cutoffFor(now, rule.years)
export const retentionReport = ({
  now = new Date().toISOString(),
  proposals = [],
  events = [],
  auditEntries = [],
  freeText = [],
  records,
  holds = [],
  schedule = RETENTION_SCHEDULE,
} = {}) => {
  const rules = Array.isArray(schedule) ? schedule : schedule.rules
  const rows = records || [
    ...proposals.map((r) => ({
      ruleId: TERMINAL.has(r.status) ? 'proposals.terminal' : 'proposals.active',
      id: r.id,
      at: r.history?.at(-1)?.at || r.createdAt,
    })),
    ...events.map((r, i) => ({ ruleId: 'events', id: String(i), at: r.at })),
    ...auditEntries.map((r, i) => ({ ruleId: 'audit', id: String(i), at: r.event.at })),
    ...freeText
      .filter((r) => r.status === 'kept')
      .map((r) => ({ ruleId: 'free-text', id: r.ref, at: r.at })),
  ]
  return {
    generatedAt: now,
    status: scheduleApproved(schedule, now) ? 'approved' : 'proposed-schedule-not-approved',
    schedule: rules.map((r) => ({ ...r })),
    overdue: rules.map((rule) => {
      const items = rows.filter((r) => r.ruleId === rule.id),
        due = items.filter((r) => recordDue(r, rule, now)),
        held = due.filter((r) => heldRecord(r, holds))
      return {
        ruleId: rule.id,
        total: items.length,
        count: due.length,
        held: held.length,
        eligible: due.length - held.length,
        action: rule.action,
        ids: ['audit', 'events'].includes(rule.id) ? [] : due.map((r) => r.id).slice(0, 100),
      }
    }),
    totals: {
      proposals: records
        ? rows.filter((r) => r.ruleId.startsWith('proposals.')).length
        : proposals.length,
      events: records ? rows.filter((r) => r.ruleId === 'events').length : events.length,
      auditEntries: records ? rows.filter((r) => r.ruleId === 'audit').length : auditEntries.length,
      freeText: records
        ? rows.filter((r) => r.ruleId.startsWith('free-text')).length
        : freeText.length,
      storedRecords: rows.length,
    },
  }
}
