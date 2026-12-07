import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { verifyAuditChain } from '@highered/demo-state'
import { STORAGE_KEY_PATTERN } from './file-storage.js'
import { isSealed, openSealedRecord } from './record-encryption.js'

const STORES = ['ledger', 'records', 'policy']

export class FileStoreMigrationError extends Error {
  constructor(code, message) { super(message); this.name = 'FileStoreMigrationError'; this.code = code }
}
const fail = (code, message) => { throw new FileStoreMigrationError(code, message) }
const fingerprint = (snapshot) => createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')

/** Read only: never instantiate createFileStorage (it creates directories and changes permissions). */
const readSnapshot = (root) => {
  try {
    if (fs.lstatSync(root).isSymbolicLink() || !fs.statSync(root).isDirectory()) fail('SOURCE_INVALID', 'The source must be a real pilot-store directory.')
    const snapshot = {}
    for (const store of STORES) {
      const dir = path.join(root, store)
      const stat = fs.lstatSync(dir)
      if (stat.isSymbolicLink() || !stat.isDirectory()) fail('SOURCE_INVALID', 'Each source store must be a real directory.')
      snapshot[store] = {}
      for (const name of fs.readdirSync(dir).sort()) {
        if (name.endsWith('.lock')) fail('SOURCE_BUSY', 'The source has a lock file. Stop the pilot and rehearse on a quiescent copy before migrating.')
        const key = name.slice(0, -5)
        if (!name.endsWith('.json') || !STORAGE_KEY_PATTERN.test(key)) fail('SOURCE_INVALID', 'Source stores must contain only files with valid JSON storage-key names.')
        const file = path.join(dir, name)
        const stat = fs.lstatSync(file)
        if (!stat.isFile() || stat.isSymbolicLink()) fail('SOURCE_INVALID', 'Source values must be regular files, never symbolic links.')
        // defineProperty avoids special-object keys changing the shape of the snapshot.
        const bytes = fs.readFileSync(file)
        const value = bytes.toString('utf8')
        if (!Buffer.from(value, 'utf8').equals(bytes)) fail('SOURCE_INVALID', 'A source value is not valid UTF-8; restore an intact copy before importing.')
        Object.defineProperty(snapshot[store], key, { value, enumerable: true })
      }
    }
    if (!STORES.some((store) => Object.keys(snapshot[store]).length)) fail('SOURCE_EMPTY', 'The source contains no pilot-store values.')
    return snapshot
  } catch (error) {
    if (error instanceof FileStoreMigrationError) throw error
    fail('SOURCE_UNREADABLE', 'The pilot-store copy could not be read. Check its location and read permissions.')
  }
}

const readDestination = (storage) => Object.fromEntries(STORES.map((store) => [store,
  Object.fromEntries(storage[store].keys().sort().map((key) => [key, storage[store].getItem(key)])),
]))

// Records sealed at rest (step 3.5.11) are copied as they are; only the proposal history is opened, to verify it.
const parseArray = (snapshot, store, key, keyring = null) => {
  let raw = snapshot[store][key]
  if (raw === undefined) return []
  if (isSealed(raw)) {
    if (!keyring) fail('RECORD_KEY_REQUIRED', 'The records are encrypted at rest. Supply the record keys (HIGHERED_RECORD_KEY and any retired keys) to verify them before migration.')
    try { raw = openSealedRecord(keyring, store, key, raw) } catch { fail('HISTORY_INVALID', 'An encrypted history does not open with the record keys supplied.') }
  }
  let value
  try { value = JSON.parse(raw) } catch { fail('HISTORY_INVALID', 'Audit, event or proposal history contains unreadable JSON.') }
  if (!Array.isArray(value)) fail('HISTORY_INVALID', 'Audit, event and proposal histories must be arrays.')
  return value
}

const history = (snapshot, signer, keyring = null) => {
  const audit = parseArray(snapshot, 'ledger', 'audit-v1', keyring)
  if (audit.some((entry) => entry?.mac !== undefined) && !signer) fail('SIGNER_REQUIRED', 'This audit history is signed. Supply the existing PLATFORM_AUDIT_HMAC_KEY to verify it before migration.')
  let checked
  try { checked = verifyAuditChain(audit, { signer }) } catch { fail('AUDIT_INVALID', 'The audit chain could not be verified.') }
  if (!checked.valid) fail('AUDIT_INVALID', 'The audit chain is broken. Restore a verified source copy before migrating.')
  const events = parseArray(snapshot, 'ledger', 'events-v1', keyring)
  const proposals = parseArray(snapshot, 'records', 'proposals-v1', keyring)
  const ids = new Set()
  for (const proposal of proposals) {
    if (!proposal || typeof proposal.id !== 'string' || !proposal.id || ids.has(proposal.id)) fail('PROPOSALS_INVALID', 'Proposal history contains missing or duplicate proposal identifiers.')
    ids.add(proposal.id)
  }
  return { audit: checked, events: events.length, proposals: proposals.length }
}

// Aggregate counts only: neither storage-key names nor JSON field names belong in a migration report.
const recordCounts = (values) => {
  const counts = { arrayRows: 0, objectFields: 0, nestedArrayRows: 0, scalarValues: 0 }
  for (const raw of Object.values(values)) {
    let value
    try { value = JSON.parse(raw) } catch { counts.scalarValues++; continue } // e.g. a timestamp probe
    if (Array.isArray(value)) counts.arrayRows += value.length
    else if (value && typeof value === 'object') {
      counts.objectFields += Object.keys(value).length
      counts.nestedArrayRows += Object.values(value).filter(Array.isArray).reduce((sum, rows) => sum + rows.length, 0)
    } else counts.scalarValues++
  }
  return counts
}

/**
 * Rehearse on a stopped file-store copy; the source is never written. The database must already be schema-migrated.
 * A target must be empty or byte-for-byte identical to the whole source: no overwrites, partial imports or merges.
 * All writes and destination verification share a transaction and table lock. An error rolls back every store.
 * Dry run is the default and performs the same preflight without inserting a value.
 */
export const migratePilotFileStores = ({ sourceRoot, destination, dryRun = true, signer = null, keyring = null } = {}) => {
  if (typeof sourceRoot !== 'string' || !sourceRoot.trim()) fail('SOURCE_REQUIRED', 'A pilot-store copy location is required.')
  if (typeof dryRun !== 'boolean') fail('MODE_INVALID', 'dryRun must be a boolean.')
  if (destination?.kind !== 'postgres' || typeof destination.withMigrationTransaction !== 'function') fail('DESTINATION_INVALID', 'The destination must be the platform Postgres store.')
  const snapshot = readSnapshot(path.resolve(sourceRoot))
  const digest = fingerprint(snapshot)
  const before = history(snapshot, signer, keyring)
  return destination.withMigrationTransaction(() => {
    const existing = readDestination(destination)
    const identical = fingerprint(existing) === digest
    if (!identical && STORES.some((store) => Object.keys(existing[store]).length)) fail('DESTINATION_CONFLICT', 'The destination is not empty and does not exactly match this source. No existing values will be overwritten.')
    if (!dryRun && !identical) {
      for (const store of STORES) for (const [key, value] of Object.entries(snapshot[store])) destination[store].setItem(key, value)
    }
    const afterSnapshot = readDestination(destination)
    if ((!dryRun || identical) && fingerprint(afterSnapshot) !== digest) fail('VERIFICATION_FAILED', 'Destination values or row counts do not match; the migration was rolled back.')
    const after = dryRun && !identical ? null : history(afterSnapshot, signer, keyring)
    if (fingerprint(readSnapshot(path.resolve(sourceRoot))) !== digest) fail('SOURCE_CHANGED', 'The source changed during migration; the migration was rolled back. Stop the pilot and use a quiescent copy.')
    return {
      dryRun, alreadyMigrated: identical, sourceFingerprint: digest,
      audit: { before: before.audit, after: after?.audit || null },
      proposals: { before: before.proposals, after: after?.proposals ?? null },
      events: { before: before.events, after: after?.events ?? null },
      stores: Object.fromEntries(STORES.map((store) => [store, {
        sourceRows: Object.keys(snapshot[store]).length,
        destinationRows: Object.keys(afterSnapshot[store]).length,
        records: { source: recordCounts(snapshot[store]), destination: recordCounts(afterSnapshot[store]) },
      }])),
    }
  })
}
