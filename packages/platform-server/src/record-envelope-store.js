import { randomUUID } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { versionAsOf, versionChange, voidRecord } from '../../../src/contracts/entity-design.js'

/**
 * Versioned, traceable records on top of a key-value storage (step 3.9.4, the entity design standard's record envelope).
 *
 * One document per collection, kept under the key the collection already used, in a shape the old readers still read:
 *
 *   { entity, version, updatedAt,
 *     rows:     { [businessKey]: values }                  the CURRENT values, exactly as before
 *     envelope: { format: 1,
 *       records: { [businessKey]: <envelope of the current version> },
 *       history: { [businessKey]: [<older versions with their values>, ...] } } }
 *
 * `rows` is what `datasetRows` and the retention inventory read, so a reader that knows nothing of the envelope sees
 * what it always saw. A document written before this step has no `envelope`: it reads as it is, and gains the envelope
 * on the first write (every existing row becomes version 1, from source `legacy-load`, load `migration:<time>`).
 *
 * The rule (VERSIONING_RULE in the contract): a change adds a version and supersedes the old one; nothing is
 * overwritten; a record entered in error is voided and kept. Sending the same values again is not a change.
 *
 * Bounds. A record keeps at most MAX_VERSIONS_PER_RECORD versions in its history. Past that, the oldest versions fold
 * into one tombstone note ({ compacted, count, fromVersion, toVersion, at }) whose values are gone; the current version
 * and the latest superseded one are never folded, and the note says that history was dropped, never that it was empty.
 *
 * As-of reads: a version answers for the days from its effectiveFrom up to, not including, its effectiveTo. A change made
 * on the same day as the version it replaces leaves that version a zero-length interval: it answers no as-of read, and
 * stays in `history()` with its own createdAt.
 *
 * Audit entries name the collection, the internal record id and the version, never a business key or a value.
 */
export const ENVELOPE_FORMAT = 1
export const MAX_VERSIONS_PER_RECORD = 100
const MAX_AUDITED_CHANGES = 200
export const LEGACY_SOURCE = 'legacy-load'

export class EnvelopeError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'EnvelopeError'
    this.code = code
    this.details = details
  }
}

const sortedJson = (value) => JSON.stringify(value, (key, item) => (item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]])) : item))
const sameValues = (left, right) => sortedJson(left) === sortedJson(right)
const day = (at) => String(at).slice(0, 10)
const ENVELOPE_KEYS = ['internalId', 'version', 'lifecycle', 'createdAt', 'updatedAt', 'effectiveFrom', 'effectiveTo', 'sourceSystem', 'sourceRecordId', 'loadId', 'supersedes']
const envelopeOf = (version) => Object.fromEntries(ENVELOPE_KEYS.map((name) => [name, version[name] ?? null]))
const clone = (value) => (value === null || value === undefined ? value : JSON.parse(JSON.stringify(value)))
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const isVersion = (entry) => entry && typeof entry === 'object' && typeof entry.lifecycle === 'string'

/**
 * @param {{ storage: object, keyFor?: (collection: string) => string, now?: () => string, newId?: () => string, audit?: object }} options
 */
export const createEnvelopeStore = ({ storage, keyFor = (collection) => collection, now = () => new Date().toISOString(), newId = () => randomUUID(), audit } = {}) => {
  if (!storage) throw new TypeError('createEnvelopeStore needs a storage.')
  const held = new Map()

  const read = (collection, { fresh = false } = {}) => {
    if (!fresh && held.has(collection)) return held.get(collection)
    const raw = storage.getItem(keyFor(collection))
    let parsed
    try { parsed = raw === null || raw === undefined ? null : JSON.parse(raw) } catch { throw new EnvelopeError('STORE_UNREADABLE', `The ${keyFor(collection)} store is unreadable. Restore it from backup before starting.`) }
    const doc = parsed && typeof parsed === 'object'
      ? { ...parsed, rows: parsed.rows || {} }
      : { entity: collection, version: 0, updatedAt: null, rows: {} }
    held.set(collection, doc)
    return doc
  }
  const locked = (collection, work) => (typeof storage.withLock === 'function' ? storage.withLock(keyFor(collection), work) : work())

  /** The full version of a current record: its envelope with its values. A row of an unmigrated document reads as version 1. */
  const currentOf = (doc, key) => {
    if (!Object.hasOwn(doc.rows, key)) return null
    const envelope = doc.envelope?.records?.[key]
    if (envelope) return { ...envelope, values: doc.rows[key] }
    return {
      internalId: null, version: 1, lifecycle: 'active', createdAt: doc.updatedAt || null, updatedAt: doc.updatedAt || null,
      effectiveFrom: doc.updatedAt ? day(doc.updatedAt) : null, effectiveTo: null, sourceSystem: LEGACY_SOURCE, sourceRecordId: key,
      loadId: null, supersedes: null, migrated: false, values: doc.rows[key],
    }
  }

  /** Give every existing row of an unmigrated document its version 1. Returns the new envelope maps; the document is not changed. */
  const migrate = (doc, at, makeId) => {
    if (doc.envelope) return { records: { ...doc.envelope.records }, history: { ...doc.envelope.history } }
    const records = {}
    const loadId = `migration:${at}`
    for (const key of Object.keys(doc.rows)) {
      records[key] = {
        internalId: makeId(), version: 1, lifecycle: 'active', createdAt: doc.updatedAt || at, updatedAt: doc.updatedAt || at,
        effectiveFrom: day(doc.updatedAt || at), effectiveTo: null, sourceSystem: LEGACY_SOURCE, sourceRecordId: key, loadId, supersedes: null,
      }
    }
    return { records, history: {} }
  }

  const compact = (entries, at) => {
    const list = [...entries]
    while (list.length > MAX_VERSIONS_PER_RECORD) {
      // Fold the oldest full version, keeping the newest entry (the latest superseded or voided one) in every case.
      const index = list.findIndex((entry, position) => isVersion(entry) && position < list.length - 1)
      if (index < 0) break
      const [dropped] = list.splice(index, 1)
      const note = list.find((entry) => !isVersion(entry) && entry.compacted)
      if (note) { note.count += 1; note.toVersion = Math.max(note.toVersion, dropped.version); note.fromVersion = Math.min(note.fromVersion, dropped.version); note.at = at }
      else list.unshift({ compacted: true, count: 1, fromVersion: dropped.version, toVersion: dropped.version, at })
    }
    return list
  }

  const commit = (collection, doc, next, at) => {
    const stamped = { ...next, entity: doc.entity || collection, version: (doc.version || 0) + 1, updatedAt: at }
    storage.setItem(keyFor(collection), JSON.stringify(stamped))
    held.set(collection, stamped)
    return stamped
  }

  const record = (type, actor, payload) => {
    if (!audit) return
    audit.append({
      event: createEvent({ type, entityRefs: [{ type: 'record-collection', id: payload.collection }], actor: actor?.kind ? { kind: actor.kind, id: actor.id } : { kind: 'system', id: 'record-envelope-store' }, at: payload.at, payload: { collection: payload.collection, changes: payload.changes, ...(payload.truncated ? { truncated: payload.truncated } : {}) } }),
    })
  }

  const store = {
    /** The collection as the old readers saw it: { entity, version, updatedAt, rows }. The envelope is not part of it. */
    view(collection) {
      const doc = read(collection)
      return { entity: doc.entity || collection, version: doc.version || 0, updatedAt: doc.updatedAt ?? null, rows: doc.rows }
    },

    /** The current version of a record, with its envelope and values, or null. */
    current: (collection, key) => clone(currentOf(read(collection), key)),

    /** Every version of a record, oldest first, current last; tombstone notes for dropped history come first. */
    history(collection, key) {
      const doc = read(collection)
      const now = currentOf(doc, key)
      return clone([...(doc.envelope?.history?.[key] || []), ...(now ? [now] : [])])
    },

    /** The version that applied on a date (YYYY-MM-DD), or null. Voided and draft versions never answer. */
    asOf(collection, key, date) {
      return versionAsOf(store.history(collection, key).filter(isVersion), date)
    },

    /**
     * Write many records in one atomic step. A row whose values did not change is not a new version.
     * `changes` is a list of { key, values, sourceRecordId?, expectedVersion? }. If a record's current version is not the
     * `expectedVersion` the caller read, nothing is written (a lost update is refused, not merged).
     * @returns {{ created: number, changed: number, unchanged: number, existed: number, version: number, changes: object[] }}
     */
    apply(collection, changes, { at = now(), actor, sourceSystem, loadId, effectiveFrom, newId: makeId = newId } = {}) {
      if (!Array.isArray(changes)) throw new TypeError('apply needs a list of changes.')
      if (!sourceSystem || typeof sourceSystem !== 'string') throw new EnvelopeError('SOURCE_REQUIRED', 'Every write names the system it came from.')
      const result = locked(collection, () => {
        const doc = read(collection, { fresh: true })
        const { records, history } = migrate(doc, at, makeId)
        const rows = { ...doc.rows }
        const out = { created: 0, changed: 0, unchanged: 0, existed: 0, changes: [] }
        const from = effectiveFrom || day(at)
        const seen = new Set()
        for (const change of changes) {
          const key = String(change.key)
          if (!key || RESERVED_KEYS.has(key)) throw new EnvelopeError('KEY_INVALID', 'A record needs a business key that is not empty or reserved.')
          if (seen.has(key)) throw new EnvelopeError('DUPLICATE_KEY', 'A record is written once in a batch; send one version of it.')
          seen.add(key)
          const values = change.values
          if (!values || typeof values !== 'object' || Array.isArray(values)) throw new EnvelopeError('VALUES_REQUIRED', 'A record is written with an object of values.')
          const present = Object.hasOwn(rows, key)
          const base = present ? { ...records[key], values: rows[key] } : null
          if (change.expectedVersion !== undefined && (base?.version ?? 0) !== change.expectedVersion) {
            throw new EnvelopeError('VERSION_CONFLICT', 'The record changed since it was read; read it again and retry.', { expected: change.expectedVersion, actual: base?.version ?? 0 })
          }
          if (base) {
            out.existed += 1
            if (sameValues(base.values, values)) { out.unchanged += 1; continue }
            const { superseded, next } = versionChange(base, { values }, { newId: makeId(), at, effectiveFrom: from, sourceSystem, loadId })
            history[key] = compact([...(history[key] || []), superseded], at)
            records[key] = { ...envelopeOf(next), ...(change.sourceRecordId ? { sourceRecordId: String(change.sourceRecordId) } : {}) }
            rows[key] = next.values
            out.changed += 1
            out.changes.push({ recordId: next.internalId, version: next.version, action: 'changed' })
          } else {
            const earlier = (history[key] || []).filter(isVersion).at(-1) || null
            const created = {
              internalId: makeId(), version: earlier ? earlier.version + 1 : 1, lifecycle: 'active', createdAt: at, updatedAt: at,
              effectiveFrom: from, effectiveTo: null, sourceSystem, sourceRecordId: String(change.sourceRecordId ?? key), loadId: loadId ?? null,
              supersedes: earlier ? earlier.internalId : null,
            }
            records[key] = created
            rows[key] = values
            out.created += 1
            out.changes.push({ recordId: created.internalId, version: created.version, action: earlier ? 'reopened' : 'created' })
          }
        }
        if (!out.created && !out.changed) return { ...out, version: doc.version || 0, wrote: false }
        const stamped = commit(collection, doc, { ...doc, rows, envelope: { format: ENVELOPE_FORMAT, records, history } }, at)
        return { ...out, version: stamped.version, wrote: true }
      })
      if (result.wrote) {
        record('record.versions.written', actor, { collection, at, changes: result.changes.slice(0, MAX_AUDITED_CHANGES), truncated: Math.max(0, result.changes.length - MAX_AUDITED_CHANGES) })
      }
      const { wrote, ...summary } = result
      return summary
    },

    /** A record entered in error: kept for the audit trail and never returned by a read. */
    void(collection, key, { at = now(), actor, expectedVersion } = {}) {
      const outcome = locked(collection, () => {
        const doc = read(collection, { fresh: true })
        const { records, history } = migrate(doc, at, newId)
        const rows = { ...doc.rows }
        if (!Object.hasOwn(rows, key)) throw new EnvelopeError('NOT_FOUND', 'No current version of that record to void.')
        const base = { ...records[key], values: rows[key] }
        if (expectedVersion !== undefined && base.version !== expectedVersion) throw new EnvelopeError('VERSION_CONFLICT', 'The record changed since it was read; read it again and retry.', { expected: expectedVersion, actual: base.version })
        const voided = voidRecord(base, { at })
        history[key] = compact([...(history[key] || []), voided], at)
        delete records[key]
        delete rows[key]
        commit(collection, doc, { ...doc, rows, envelope: { format: ENVELOPE_FORMAT, records, history } }, at)
        return { recordId: voided.internalId, version: voided.version, action: 'voided' }
      })
      record('record.versions.written', actor, { collection, at, changes: [outcome] })
      return outcome
    },

    /** Counts only: how many records and versions a collection holds and whether any history was folded. */
    stats(collection) {
      const doc = read(collection)
      const lists = Object.values(doc.envelope?.history || {})
      return {
        enveloped: Boolean(doc.envelope), current: Object.keys(doc.rows).length,
        superseded: lists.reduce((sum, list) => sum + list.filter((entry) => isVersion(entry) && entry.lifecycle === 'superseded').length, 0),
        voided: lists.reduce((sum, list) => sum + list.filter((entry) => isVersion(entry) && entry.lifecycle === 'voided').length, 0),
        compactedNotes: lists.reduce((sum, list) => sum + list.filter((entry) => !isVersion(entry)).length, 0),
      }
    },

    /** Forget what is held in memory, so the next read comes from storage (a restart does the same). */
    reload: (collection) => (collection ? held.delete(collection) : held.clear()),
  }
  return store
}
