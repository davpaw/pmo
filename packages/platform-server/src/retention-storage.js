import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
  RETENTION_SCHEDULE,
  RetentionError,
  TERMINAL,
  validateRetentionSchedule,
} from './retention.js'
export const RETENTION_CONTROL_KEY = 'retention-control-v1'
export const retentionDigest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const retentionScheduleFromEnvironment = (env = process.env) => {
  if (!env.PLATFORM_RETENTION_SCHEDULE_FILE) return RETENTION_SCHEDULE
  try {
    const schedule = JSON.parse(readFileSync(env.PLATFORM_RETENTION_SCHEDULE_FILE, 'utf8'))
    if (validateRetentionSchedule(schedule).length) throw Error('invalid')
    return schedule
  } catch {
    throw new RetentionError(
      'RETENTION_SCHEDULE_INVALID',
      'The configured retention schedule is unreadable or invalid; disposal is disabled.',
      503,
    )
  }
}
/** Only metadata is exposed; raw records stay inside the disposal service. Unknown keys are kept. */
export const storedRetentionRecords = (storage) => {
  const out = []
  const add = (ruleId, id, value, at, subjectIds = [], subjectUnknown = false) =>
    out.push({
      ruleId,
      id: String(id),
      at,
      subjectIds: subjectIds.filter(Boolean),
      subjectUnknown,
      digest: retentionDigest(value),
    })
  for (const store of ['records', 'policy', 'ledger'])
    for (const key of storage[store].keys()) {
      let value
      try {
        value = JSON.parse(storage[store].getItem(key))
      } catch {
        throw new RetentionError(
          'RETENTION_STORE_INVALID',
          'Stored records cannot be inventoried; disposal is disabled.',
          503,
        )
      }
      const rows = Array.isArray(value) ? value : Object.values(value || {})
      if (key === 'proposals-v1')
        for (const r of rows)
          add(
            TERMINAL.has(r.status) ? 'proposals.terminal' : 'proposals.active',
            r.id,
            r,
            r.history?.at(-1)?.at || r.createdAt,
            [r.intent?.subject?.id],
          )
      else if (key === 'free-text-v1')
        for (const r of rows) {
          add(
            r.redaction ? 'free-text.tombstones' : 'free-text',
            r.ref,
            r,
            r.at,
            r.owner?.type === 'person' ? [r.owner.id] : [],
            r.owner?.type !== 'person',
          )
        }
      else if (key === 'state-v1')
        for (const [person, entries] of Object.entries(value))
          for (const [stateKey, r] of Object.entries(entries))
            add(
              r.value === null ? 'state.tombstones' : stateKeyClass(stateKey),
              JSON.stringify([person, stateKey]),
              r,
              r.updatedAt,
              [person],
            )
      else if (key === 'policy-registry-v1' || key === 'institution-access-v1') {
        for (const r of value.published || []) add('policy.history', r.id, r, r.publishedAt)
        for (const r of value.drafts || []) add('policy.drafts', r.id, r, r.createdAt)
      } else if (key === 'audit-v1' || key === 'events-v1')
        rows.forEach((r, i) =>
          add(key === 'audit-v1' ? 'audit' : 'events', r.id || i, r, r.event?.at || r.at),
        )
      else if (key === 'consent-v1')
        for (const [id, r] of Object.entries(value)) add('consent', id, r, r.updatedAt, [id])
      else if (key === 'access-sessions-v1') {
        for (const [kind, entries] of Object.entries(value))
          for (const [id, r] of Object.entries(entries))
            add(
              'access.sessions',
              `${kind}:${id}`,
              r,
              typeof r === 'object' && Number.isFinite(r.createdAt)
                ? new Date(r.createdAt).toISOString()
                : undefined,
            )
      } else if (
        key === 'assignments-v1' ||
        key === 'authorizations-v1' ||
        key === 'imports-v1' ||
        key === 'certificate-documents-v1'
      )
        rows.forEach((r, i) =>
          add(
            {
              'assignments-v1': 'assignments',
              'authorizations-v1': 'authorizations',
              'imports-v1': 'imports',
              'certificate-documents-v1': 'certificates',
            }[key],
            r.id || i,
            r,
            r.createdAt,
          ),
        )
      else if (key.startsWith('dataset-')) {
        Object.entries(value.rows || {}).forEach(([id, r]) =>
          add('datasets', `${key}:${id}`, r, value.updatedAt),
        )
        // Older versions of a record hold the same people's data, so they are inventoried with it (step 3.9.4).
        // A tombstone note for folded history holds no values and is not a record.
        Object.entries(value.envelope?.history || {}).forEach(([id, list]) =>
          list
            .filter((r) => r && typeof r.lifecycle === 'string')
            .forEach((r) => add('datasets', `${key}:${id}:v${r.version}`, r, r.createdAt)),
        )
      }
      else if (/^owner-.+-v1$/.test(key) && value && typeof value === 'object' && value.tables) {
        // Owner overlays (step 3.9.9): each current row and each earlier version holds the same people's data, so each is
        // inventoried, under the datasets rule (kept until the college classifies them). Decisions hold ids and results only.
        for (const [table, list] of Object.entries(value.tables))
          for (const r of list) add('datasets', `${key}:${table}:${r.id || r.studentId}`, r, value.envelope?.records?.[table]?.[r.id || r.studentId]?.updatedAt || value.decisions?.at(-1)?.at)
        for (const [table, byRow] of Object.entries(value.envelope?.history || {}))
          for (const [id, list] of Object.entries(byRow))
            list.filter((r) => r && typeof r.lifecycle === 'string').forEach((r) => add('datasets', `${key}:${table}:${id}:v${r.version}`, r, r.createdAt))
        add('unknown.storage', `${store}:${key}:decisions`, value.decisions || [])
      }
      else
        add(
          key === RETENTION_CONTROL_KEY ? 'retention.control' : 'unknown.storage',
          `${store}:${key}`,
          value,
        )
    }
  return out
}
import { getStorageEntry, STORAGE_CLASSES } from '@highered/demo-state'
const stateKeyClass = (key) =>
  getStorageEntry(key)?.class === STORAGE_CLASSES.HANDOFF
    ? 'state.handoffs'
    : getStorageEntry(key)?.class === STORAGE_CLASSES.PREFERENCE
      ? 'state.preferences'
      : 'unknown.storage'
