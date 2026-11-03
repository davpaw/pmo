import { randomUUID } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import {
  RETENTION_SCHEDULE,
  RetentionError,
  heldRecord,
  recordDue,
  retentionReport,
  scheduleApproved,
  validateRetentionSchedule,
} from './retention.js'
import {
  RETENTION_CONTROL_KEY,
  retentionDigest,
  storedRetentionRecords,
} from './retention-storage.js'
const clone = (value) => JSON.parse(JSON.stringify(value))
const fail = (code, message, status) => {
  throw new RetentionError(code, message, status)
}
const safeId = (value) =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:@+-]{0,127}$/.test(value)
/** No timer deletes data. A person prepares a list, a different registrar approves its digest, then it runs. */
export const createRetentionDisposal = ({
  storage,
  audit,
  now = () => new Date().toISOString(),
  getSchedule = () => RETENTION_SCHEDULE,
  dispose,
} = {}) => {
  const load = () => {
    const raw = storage.records.getItem(RETENTION_CONTROL_KEY)
    try {
      const state = raw == null ? { jobs: [], holds: [] } : JSON.parse(raw)
      if (!Array.isArray(state.jobs) || !Array.isArray(state.holds)) throw Error('invalid')
      return state
    } catch {
      return fail(
        'RETENTION_CONTROL_INVALID',
        'Retention approvals and holds are unreadable; disposal is disabled.',
        503,
      )
    }
  }
  load()
  const save = (state) => storage.records.setItem(RETENTION_CONTROL_KEY, JSON.stringify(state))
  const locked = (fn) =>
    storage.records.withLock ? storage.records.withLock(RETENTION_CONTROL_KEY, fn) : fn()
  const schedule = () => {
    const value = getSchedule()
    if (!Array.isArray(value) && validateRetentionSchedule(value).length)
      fail(
        'RETENTION_SCHEDULE_INVALID',
        'The retention schedule is invalid; disposal is disabled.',
        503,
      )
    return value
  }
  const approved = () => {
    const s = schedule()
    if (!scheduleApproved(s, now()))
      fail(
        'RETENTION_NOT_APPROVED',
        'The registrar must approve an effective retention schedule before disposal.',
      )
    return s
  }
  const actorCheck = (actor, role) => {
    if (
      actor?.kind !== 'person' ||
      !safeId(actor.id) ||
      !actor.roles?.some((r) => role.includes(r))
    )
      fail('RETENTION_ROLE_REQUIRED', 'An authorized person must perform this action.', 403)
  }
  const log = (type, actor, payload) => {
    if (!audit.verify().valid || storage.ledger.failed)
      fail(
        'RETENTION_AUDIT_UNAVAILABLE',
        'Disposal requires a healthy append-only audit ledger.',
        503,
      )
    const count = audit.entries().length
    audit.append({
      event: createEvent({
        type,
        actor: { kind: 'person', id: actor.id },
        entityRefs: [],
        at: now(),
        payload,
      }),
    })
    if (storage.ledger.failed || audit.entries().length !== count + 1)
      fail('RETENTION_AUDIT_UNAVAILABLE', 'The retention audit event could not be persisted.', 503)
  }
  const all = () => storedRetentionRecords(storage)
  const unheld = (record, state) => {
    if (heldRecord(record, state.holds))
      fail('RETENTION_LEGAL_HOLD', 'A legal hold suspends disposal of this record.')
  }
  const jobDigest = (job) =>
    retentionDigest({
      id: job.id,
      createdBy: job.createdBy,
      scheduleDigest: job.scheduleDigest,
      items: job.items,
    })
  const result = (job) => clone(job)
  return {
    report() {
      const s = schedule(),
        state = load()
      return retentionReport({ now: now(), schedule: s, records: all(), holds: state.holds })
    },
    control() {
      return clone(load())
    },
    assertNotHeld(record) {
      unheld(record, load())
    },
    canDeleteHandoff(personId, key) {
      const record = {
        ruleId: 'state.handoffs',
        id: JSON.stringify([personId, key]),
        subjectIds: [personId],
      }
      unheld(record, load())
      const s = schedule()
      return (
        scheduleApproved(s, now()) &&
        s.rules.find((r) => r.id === 'state.handoffs')?.selfServiceDeletion === true
      )
    },
    hold(actor, input = {}) {
      return locked(() => {
        actorCheck(actor, ['registrar', 'institution-admin'])
        if (
          !['litigation', 'investigation', 'records-request'].includes(input.reasonCode) ||
          [input.subjectId, input.recordId].some(
            (v) => v !== undefined && (typeof v !== 'string' || v.length < 1 || v.length > 300),
          ) ||
          (input.ruleId !== undefined && !RETENTION_SCHEDULE.some((r) => r.id === input.ruleId))
        )
          fail('RETENTION_HOLD_INVALID', 'Name a valid hold scope and reason code.', 400)
        const state = load(),
          hold = {
            id: randomUUID(),
            reasonCode: input.reasonCode,
            ruleId: input.ruleId || null,
            recordId: input.recordId || null,
            subjectId: input.subjectId || null,
            createdBy: actor.id,
            createdAt: now(),
          }
        log('platform.retention_hold_created', actor, {
          holdId: hold.id,
          reasonCode: hold.reasonCode,
        })
        state.holds.push(hold)
        save(state)
        return clone(hold)
      })
    },
    release(actor, id) {
      return locked(() => {
        actorCheck(actor, ['registrar'])
        const state = load(),
          hold = state.holds.find((h) => h.id === id)
        if (!hold) fail('RETENTION_NOT_FOUND', 'No such hold.', 404)
        if (!hold.releasedAt) {
          log('platform.retention_hold_released', actor, { holdId: id })
          hold.releasedAt = now()
          hold.releasedBy = actor.id
          save(state)
        }
        return clone(hold)
      })
    },
    prepare(actor, selections) {
      return locked(() => {
        actorCheck(actor, ['registrar', 'institution-admin'])
        const s = approved(),
          state = load()
        if (
          !Array.isArray(selections) ||
          !selections.length ||
          selections.length > 100 ||
          new Set(selections.map((x) => JSON.stringify([x?.ruleId, x?.id]))).size !==
            selections.length
        )
          fail('RETENTION_LIST_INVALID', 'Select 1–100 unique record references.', 400)
        const rows = all(),
          items = selections.map((item) => {
            const record = rows.find((r) => r.ruleId === item?.ruleId && r.id === item?.id),
              rule = s.rules.find((r) => r.id === item?.ruleId)
            if (
              !record ||
              !['delete', 'redact'].includes(rule?.action) ||
              !recordDue(record, rule, now())
            )
              fail(
                'RETENTION_NOT_ELIGIBLE',
                'The selected record is not eligible for an implemented disposal action.',
              )
            unheld(record, state)
            return {
              ruleId: record.ruleId,
              id: record.id,
              digest: record.digest,
              action: rule.action,
            }
          })
        const job = {
          id: randomUUID(),
          status: 'pending_approval',
          createdBy: actor.id,
          createdAt: now(),
          scheduleDigest: retentionDigest(s),
          items,
          completed: [],
        }
        job.digest = retentionDigest({
          id: job.id,
          createdBy: job.createdBy,
          scheduleDigest: job.scheduleDigest,
          items,
        })
        log('platform.retention_disposal_prepared', actor, {
          jobId: job.id,
          digest: job.digest,
          count: items.length,
        })
        state.jobs.push(job)
        save(state)
        return result(job)
      })
    },
    approve(actor, id, digest) {
      return locked(() => {
        actorCheck(actor, ['registrar'])
        const state = load(),
          job = state.jobs.find((j) => j.id === id)
        if (!job) fail('RETENTION_NOT_FOUND', 'No such disposal list.', 404)
        if (job.createdBy === actor.id)
          fail(
            'RETENTION_SEPARATION_OF_DUTIES',
            'A different registrar must review this list.',
            403,
          )
        if (
          job.status !== 'pending_approval' ||
          digest !== job.digest ||
          job.digest !== jobDigest(job) ||
          job.scheduleDigest !== retentionDigest(approved())
        )
          fail('RETENTION_REVIEW_STALE', 'Review the current list and effective schedule again.')
        log('platform.retention_disposal_approved', actor, { jobId: id, digest })
        job.status = 'approved'
        job.approvedBy = actor.id
        job.approvedAt = now()
        save(state)
        return result(job)
      })
    },
    run(actor, id) {
      return locked(() => {
        actorCheck(actor, ['registrar', 'institution-admin'])
        const state = load(),
          job = state.jobs.find((j) => j.id === id)
        if (!job) fail('RETENTION_NOT_FOUND', 'No such disposal list.', 404)
        if (job.status === 'complete') return result(job)
        const s = approved()
        if (
          job.status !== 'approved' ||
          !job.approvedBy ||
          job.digest !== jobDigest(job) ||
          !audit
            .entries()
            .some(
              (entry) =>
                entry.event?.type === 'platform.retention_disposal_approved' &&
                entry.event.payload?.jobId === job.id &&
                entry.event.payload?.digest === job.digest &&
                entry.event.actor?.id === job.approvedBy,
            ) ||
          job.scheduleDigest !== retentionDigest(s)
        )
          fail(
            'RETENTION_REVIEW_REQUIRED',
            'Only a reviewed list under the current approved schedule may run.',
          )
        const rows = all()
        for (const item of job.items.filter(
          (item) => !job.completed.includes(item.id + '|' + item.ruleId),
        )) {
          const record = rows.find((r) => r.ruleId === item.ruleId && r.id === item.id)
          if (
            !record ||
            record.digest !== item.digest ||
            !recordDue(
              record,
              s.rules.find((r) => r.id === item.ruleId),
              now(),
            )
          )
            fail(
              'RETENTION_REVIEW_STALE',
              'A selected record changed; prepare a new disposal list.',
            )
          unheld(record, state)
        }
        for (const item of job.items) {
          const key = item.id + '|' + item.ruleId
          if (job.completed.includes(key)) continue
          // Re-read holds and approval for every item; never act on the request's version of a record.
          const current = all().find((r) => r.ruleId === item.ruleId && r.id === item.id)
          if (!current) fail('RETENTION_REVIEW_STALE', 'The reviewed record no longer exists.')
          unheld(current, load())
          if (
            !current ||
            current.digest !== item.digest ||
            retentionDigest(approved()) !== job.scheduleDigest
          )
            fail('RETENTION_REVIEW_STALE', 'The reviewed disposal facts changed.')
          log('platform.retention_disposal_started', actor, {
            jobId: id,
            ruleId: item.ruleId,
            recordDigest: item.digest,
          })
          dispose(item, actor)
          log('platform.retention_disposal_completed', actor, {
            jobId: id,
            ruleId: item.ruleId,
            recordDigest: item.digest,
          })
          job.completed.push(key)
          save(state)
        }
        job.status = 'complete'
        job.completedAt = now()
        save(state)
        return result(job)
      })
    },
  }
}
