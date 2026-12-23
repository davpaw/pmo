import { createEvent } from '../../../src/contracts/event.js'
import { ENTITIES, REFERENCES, convertRows, entityNames, recordKey } from '../../customer-onboarding/src/index.js'
import { createEnvelopeStore } from './record-envelope-store.js'
import { recordRegistrationChanges } from './registration-events.js'

/**
 * A new customer's data goes in as a staged batch, and only a second person publishes it.
 *
 *   stage    the server converts the rows itself (the sender's claim about them is not used), keeps the
 *            accepted rows, and reports rejects by row, column and kind of problem, never by value
 *   publish  a different person approves; the rows are upserted by key into the entity's dataset, after
 *            checking that what they refer to (a section's course, a student's program) is already published
 *   discard  drops a staged batch and its rows
 *
 * A record can wait in only one file at a time: a row whose key is already in another staged file is
 * rejected (`already_staged`), so a file split into parts cannot repeat a record across the parts, and a
 * corrected file replaces the old one only after the old one is discarded. A record that is already
 * published may be sent again; that updates it, and the batch says how many it will update.
 *
 * Rows are people's data, so they live in the records store and are never returned by this API: a batch is
 * shown as counts, headers and rejects. Once published or discarded, a batch keeps its counts and drops its rows.
 */
export class ImportError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'ImportError'
    this.code = code
    this.details = details
  }
}

export const MAX_ROWS_PER_BATCH = 5000
const MAX_COLUMNS = 60
const MAX_TEXT = 1000
// A course description is prose people read and may be Markdown; it is kept whole up to this bound rather than cut at the general limit.
const MAX_TEXT_BY_COLUMN = Object.freeze({ 'courses.description': 8000 })
const MAX_REJECTS_KEPT = 200
const MAX_ORPHAN_IDS = 20
const BATCHES_KEY = 'imports-v1'
const datasetKey = (entity) => `dataset-${entity.replaceAll('_', '-')}-v1`
const clip = (value, max = 120) => String(value ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max)

export const createImportStore = ({ storage, audit, now = () => new Date().toISOString(), newId = () => globalThis.crypto.randomUUID(), newRecordId } = {}) => {
  if (!storage) throw new TypeError('createImportStore needs a storage.')
  const load = () => {
    const raw = storage.getItem(BATCHES_KEY)
    if (raw === null || raw === undefined) return []
    try { return JSON.parse(raw) } catch { throw new Error(`The ${BATCHES_KEY} store is unreadable. Restore it from backup before starting.`) }
  }
  let batches = load()
  const persist = () => storage.setItem(BATCHES_KEY, JSON.stringify(batches))
  // A published dataset lives in the record envelope store (step 3.9.4): the same document and key as before, with the
  // current rows unchanged and every version of every record kept beside them. It is read once and then held.
  const records = createEnvelopeStore({ storage, keyFor: datasetKey, now, audit, ...(newRecordId ? { newId: newRecordId } : {}) })
  const dataset = (entity) => records.view(entity)

  const view = (batch, { withRejects = false } = {}) => ({
    id: batch.id, entity: batch.entity, status: batch.status, source: batch.source,
    stagedBy: batch.stagedBy, stagedAt: batch.stagedAt, publishedBy: batch.publishedBy ?? null, publishedAt: batch.publishedAt ?? null,
    decision: batch.decision ?? null, summary: batch.summary, resolution: batch.resolution,
    updatesPublished: batch.updatesPublished ?? 0,
    ...(withRejects ? { rejected: batch.rejected } : {}),
  })
  const find = (id) => {
    const batch = batches.find((item) => item.id === id)
    if (!batch) throw new ImportError('IMPORT_NOT_FOUND', 'No such import.')
    return batch
  }
  const record = (type, actor, batch, payload = {}) => {
    const event = createEvent({ type, entityRefs: [{ type: 'import', id: batch.id }], actor: { kind: 'person', id: actor.id }, at: now(), payload: { entity: batch.entity, ...payload } })
    audit.append({ event })
    return event
  }

  const checkRows = (rows, entity) => {
    if (!Array.isArray(rows) || !rows.length) throw new ImportError('IMPORT_INVALID', 'Send rows as a non-empty list.')
    if (rows.length > MAX_ROWS_PER_BATCH) throw new ImportError('IMPORT_INVALID', `Send at most ${MAX_ROWS_PER_BATCH} rows in a batch; send the rest as another batch.`)
    return rows.map((row, position) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new ImportError('IMPORT_INVALID', 'Every row must be an object of column to value.')
      const entries = Object.entries(row)
      if (entries.length > MAX_COLUMNS) throw new ImportError('IMPORT_INVALID', `A row has more than ${MAX_COLUMNS} columns.`)
      const clean = Object.create(null)
      for (const [name, value] of entries) {
        if (name.length > 100 || (value !== null && !['string', 'number', 'boolean'].includes(typeof value))) throw new ImportError('IMPORT_INVALID', 'Values must be text, numbers, or empty.')
        // Prose with its own bound is refused when it is longer, never cut: a shortened description would read as the whole one.
        const bound = MAX_TEXT_BY_COLUMN[`${entity}.${name}`]
        if (bound && value !== null && String(value).length > bound) throw new ImportError('IMPORT_INVALID', `Row ${position + 1}: ${name} is longer than ${bound} characters. Shorten it; it is not cut for you.`)
        clean[name] = value === null ? '' : String(value).slice(0, bound ?? MAX_TEXT)
      }
      return clean
    })
  }

  const api = {
    /** Every version of every published record, for server-side readers and audits. Never returned by the import routes. */
    versions: records,

    entities: () => entityNames().map((name) => ({
      entity: name, title: ENTITIES[name].title, wave: ENTITIES[name].wave, key: ENTITIES[name].key,
      columns: ENTITIES[name].columns, references: REFERENCES[name] || [],
    })),

    stage({ actor, entity, rows, headers, approvedMappings, source } = {}) {
      if (!ENTITIES[entity]) throw new ImportError('ENTITY_UNKNOWN', 'That is not an entity this platform loads.', { entities: entityNames() })
      const clean = checkRows(rows, entity)
      const names = Array.isArray(headers) ? headers.slice(0, MAX_COLUMNS * 2).map((item) => clip(item, 100)) : undefined
      const mappings = approvedMappings && typeof approvedMappings === 'object' && !Array.isArray(approvedMappings)
        ? Object.fromEntries(Object.entries(approvedMappings).slice(0, MAX_COLUMNS).map(([column, header]) => [clip(column, 60), clip(header, 100)])) : {}
      const existingKeys = new Set(batches.filter((item) => item.entity === entity && item.status === 'staged').flatMap((item) => item.accepted.map((row) => recordKey(entity, row))))
      const done = convertRows({ entity, rows: clean, headers: names, approvedMappings: mappings, existingKeys })
      if (!done.ok) throw new ImportError('IMPORT_STOPPED', 'The file cannot be loaded as it is.', { stoppedFor: done.stoppedFor, resolution: done.resolution })
      const batch = {
        id: newId(), entity, status: 'staged', source: clip(source, 200) || null, stagedBy: actor.id, stagedAt: now(),
        summary: done.summary, resolution: done.resolution,
        rejected: done.rejected.slice(0, MAX_REJECTS_KEPT), rejectedTruncated: done.rejected.length > MAX_REJECTS_KEPT,
        accepted: done.accepted, duplicateKeys: done.duplicateKeys || [],
        updatesPublished: done.accepted.filter((row) => dataset(entity).rows[recordKey(entity, row)]).length,
      }
      batches.push(batch)
      try { persist() } catch (error) { batches.pop(); throw error }
      record('import.staged', actor, batch, { source: batch.source, total: done.summary.total, accepted: done.summary.accepted, rejected: done.summary.rejected })
      return view(batch, { withRejects: true })
    },

    get: (id) => view(find(id), { withRejects: true }),
    list: ({ status, entity } = {}) => batches.filter((item) => (!status || item.status === status) && (!entity || item.entity === entity)).map((item) => view(item)),

    publish(id, { actor, rationale, acknowledgeRejected = false } = {}) {
      const batch = find(id)
      if (batch.status !== 'staged') throw new ImportError('NOT_STAGED', `This import is ${batch.status}; only a staged import can be published.`)
      if (batch.stagedBy === actor.id) throw new ImportError('SEPARATION_OF_DUTIES', 'A different person than the one who staged the file must publish it.')
      const why = clip(rationale, 2000)
      if (!why) throw new ImportError('RATIONALE_REQUIRED', 'Say what you checked before publishing.')
      if (!batch.summary.accepted) throw new ImportError('NOTHING_TO_PUBLISH', 'Every row was rejected; fix the file and stage it again.')
      if (batch.summary.rejected && acknowledgeRejected !== true) {
        throw new ImportError('REJECTS_NOT_ACKNOWLEDGED', `${batch.summary.rejected} rows were rejected and will not be loaded. Confirm with acknowledgeRejected.`, { rejected: batch.summary.rejected, byError: batch.summary.byError })
      }
      // What a row refers to must already be published, so a section never points at a course that is not there.
      const refs = REFERENCES[batch.entity] || []
      const targets = [...new Set(refs.map((ref) => ref.entity))]
      const missing = targets.filter((target) => !Object.keys(dataset(target).rows).length)
      if (missing.length) throw new ImportError('WAVE_ORDER', 'Publish what this refers to first.', { publishFirst: missing })
      const index = Object.fromEntries(targets.map((target) => [target, Object.fromEntries(ENTITIES[target].key.map((column) => [column, new Set(Object.values(dataset(target).rows).map((row) => row[column]))]))]))
      const unresolved = {}
      for (const row of batch.accepted) {
        for (const ref of refs) {
          // An optional reference left blank refers to nothing; a required one cannot be blank, because staging rejected it.
          if (row[ref.column] === undefined || row[ref.column] === '') continue
          if (!index[ref.entity][ref.targetColumn].has(row[ref.column])) unresolved[ref.column] = (unresolved[ref.column] || 0) + 1
        }
      }
      if (Object.keys(unresolved).length) throw new ImportError('REFERENCES_UNRESOLVED', 'Some rows refer to records that are not published.', { unresolved })

      // Every row is written as a version of its record: a changed row supersedes the old version and a row sent again
      // unchanged adds nothing. One atomic write; a failed write leaves the held dataset as it was.
      // What each row stood at before this publication, so a change the registrar needs to know about can be told from a row sent again.
      const accepted = batch.accepted
      const standing = accepted.map((row) => { const held = dataset(batch.entity).rows[recordKey(batch.entity, row)]; return held && { status: held.status, grade: held.grade, kind: held.kind, credits_needed: held.credits_needed, courses_needed: held.courses_needed } })
      const written = records.apply(batch.entity, batch.accepted.map((row) => ({ key: recordKey(batch.entity, row), values: row })), {
        at: now(), actor: { kind: 'person', id: actor.id }, sourceSystem: batch.source || 'unspecified-import', loadId: batch.id,
      })
      const { created, existed: updated, changed, unchanged } = written
      const target = dataset(batch.entity)
      Object.assign(batch, { status: 'published', publishedBy: actor.id, publishedAt: now(), decision: { rationale: why, created, updated, newVersions: changed, unchanged, rejectedLeftOut: batch.summary.rejected }, accepted: [] })
      persist()
      const published = record('import.published', actor, batch, { created, updated, rejectedLeftOut: batch.summary.rejected, datasetVersion: target.version })
      recordRegistrationChanges({ audit, actor, batch, rows: accepted, standing, cause: published, datasetVersion: target.version, at: batch.publishedAt, enrollmentRows: () => Object.values(dataset('enrollments').rows), transferRows: () => Object.values(dataset('transfer_credits').rows), studentRows: () => Object.values(dataset('students').rows) })
      return view(batch)
    },

    discard(id, { actor, rationale } = {}) {
      const batch = find(id)
      if (batch.status !== 'staged') throw new ImportError('NOT_STAGED', `This import is ${batch.status}; only a staged import can be discarded.`)
      const why = clip(rationale, 2000)
      if (!why) throw new ImportError('RATIONALE_REQUIRED', 'Say why this is being discarded.')
      Object.assign(batch, { status: 'discarded', publishedBy: null, publishedAt: null, decision: { rationale: why, discardedBy: actor.id, at: now() }, accepted: [] })
      persist()
      record('import.discarded', actor, batch, {})
      return view(batch)
    },

    /**
     * Per entity: what was received, staged, rejected (by cause) and published, how old the published data is, and what is
     * wrong in it. Orphans and duplicates are listed by key, never by content, and only up to a cap with the full count beside it.
     */
    reconciliation() {
      const at = now()
      return entityNames().map((name) => {
        const own = batches.filter((item) => item.entity === name)
        const total = (status, field) => own.filter((item) => item.status === status).reduce((sum, item) => sum + (item.summary?.[field] || 0), 0)
        const published = dataset(name)
        const kept = own.filter((item) => item.status !== 'discarded')
        const rejectedByCause = {}
        for (const item of kept) for (const [code, count] of Object.entries(item.summary.byError || {})) rejectedByCause[code] = (rejectedByCause[code] || 0) + count
        const publishTimes = own.filter((item) => item.status === 'published').map((item) => item.publishedAt).sort()
        const repeatedKeys = [...new Set(kept.flatMap((item) => item.duplicateKeys || []))]
        const rows = Object.values(published.rows)
        const orphans = []
        let orphanCount = 0
        for (const ref of REFERENCES[name] || []) {
          const known = new Set(Object.values(dataset(ref.entity).rows).map((row) => row[ref.targetColumn]))
          for (const row of rows) {
            if (row[ref.column] === undefined || row[ref.column] === '' || known.has(row[ref.column])) continue
            orphanCount += 1
            if (orphans.length < MAX_ORPHAN_IDS) orphans.push({ column: ref.column, refersTo: ref.entity, key: ENTITIES[name].key.map((column) => row[column]).join(' / ') })
          }
        }
        return {
          entity: name, wave: ENTITIES[name].wave,
          received: own.reduce((sum, item) => sum + item.summary.total, 0),
          staged: total('staged', 'accepted'),
          publishedBatches: publishTimes.length,
          publishedRows: rows.length,
          rejected: kept.reduce((sum, item) => sum + item.summary.rejected, 0),
          rejectedByCause,
          discarded: own.filter((item) => item.status === 'discarded').length,
          datasetVersion: published.version, updatedAt: published.updatedAt,
          firstPublishedAt: publishTimes[0] ?? null,
          lastPublishedAt: publishTimes.at(-1) ?? null,
          ageHours: published.updatedAt ? Math.max(0, Math.round((Date.parse(at) - Date.parse(published.updatedAt)) / 36e5)) : null,
          updatedByResend: own.filter((item) => item.status === 'published').reduce((sum, item) => sum + (item.decision?.updated || 0), 0),
          duplicates: { rejected: (rejectedByCause.duplicate_key || 0) + (rejectedByCause.already_staged || 0), keys: repeatedKeys.slice(0, MAX_ORPHAN_IDS), keysTruncated: repeatedKeys.length > MAX_ORPHAN_IDS },
          orphans: { count: orphanCount, refs: orphans, truncated: orphanCount > orphans.length },
          state: !rows.length ? (total('staged', 'accepted') ? 'staged-not-published' : 'not-loaded') : orphanCount || Object.keys(rejectedByCause).length ? 'needs-attention' : 'loaded',
        }
      })
    },

    /** Published rows for a server-side reader (a domain read handler). Never exposed by the import routes. */
    datasetRows: (entity) => (ENTITIES[entity] ? Object.values(dataset(entity).rows) : []),

    /** Changes whenever a published dataset does, so a reader knows when to rebuild what it derived from them. */
    datasetVersion: (...entities) => entities.map((entity) => (ENTITIES[entity] ? dataset(entity).version : 0)).join('.'),
  }
  return api
}
