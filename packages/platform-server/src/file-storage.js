import fs from 'node:fs'
import path from 'node:path'

/**
 * localStorage-compatible storage on the local filesystem.
 *
 * Durable store decision (Phase 7): the event log, audit log, proposal records,
 * and policies already talk to a `getItem` / `setItem` interface, so the first
 * server store is plain files behind that interface. A database adapter that
 * implements the same three methods replaces this without touching callers.
 *
 * Properties the callers rely on:
 * - writes are atomic (temp file, fsync, rename), so a crash leaves the old or
 *   the new value, never half of one;
 * - files are owner-only (0600 in a 0700 directory), because the values hold
 *   student records;
 * - keys are restricted to a safe alphabet, so a key can never name a path;
 * - a failed write is remembered in `failed` instead of being swallowed. The
 *   audit log catches storage errors so the demo keeps running; the server
 *   reads `failed` and stops accepting changes rather than act without a record.
 */
const KEY = /^[a-z0-9][a-z0-9._-]{0,80}$/
const DIR_MODE = 0o700
const FILE_MODE = 0o600

export const createFileStorage = ({ dir, fsImpl = fs } = {}) => {
  if (!dir || typeof dir !== 'string') throw new TypeError('createFileStorage needs a directory.')
  const root = path.resolve(dir)
  fsImpl.mkdirSync(root, { recursive: true, mode: DIR_MODE })
  fsImpl.chmodSync(root, DIR_MODE)

  const fileFor = (key) => {
    if (!KEY.test(String(key))) throw new RangeError(`Invalid storage key: ${JSON.stringify(String(key).slice(0, 40))}`)
    return path.join(root, `${key}.json`)
  }

  const storage = {
    failed: null,
    getItem(key) {
      try {
        return fsImpl.readFileSync(fileFor(key), 'utf8')
      } catch (error) {
        if (error.code === 'ENOENT') return null
        throw error
      }
    },
    setItem(key, value) {
      const file = fileFor(key)
      const temp = `${file}.${process.pid}.tmp`
      let descriptor = null
      try {
        descriptor = fsImpl.openSync(temp, 'w', FILE_MODE)
        fsImpl.writeSync(descriptor, String(value))
        fsImpl.fsyncSync(descriptor)
        fsImpl.closeSync(descriptor)
        descriptor = null
        fsImpl.renameSync(temp, file)
      } catch (error) {
        storage.failed = error
        if (descriptor !== null) { try { fsImpl.closeSync(descriptor) } catch { /* already failing */ } }
        try { fsImpl.unlinkSync(temp) } catch { /* nothing to clean up */ }
        throw error
      }
    },
    removeItem(key) {
      try { fsImpl.unlinkSync(fileFor(key)) } catch (error) { if (error.code !== 'ENOENT') throw error }
    },
    /** Prove the directory is writable again, then clear the failure. Returns true when cleared. */
    recover() {
      const before = storage.failed
      try {
        storage.setItem('probe', new Date().toISOString())
        storage.failed = null
        return true
      } catch {
        storage.failed = before || storage.failed
        return false
      }
    },
    keys: () => fsImpl.readdirSync(root).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)),
    directory: root,
  }
  return storage
}

/**
 * Protected-record segregation. Three stores in three directories, so access
 * and backup rules can differ: the ledger (append-only history, auditor
 * readable), records (personal and academic data about people), and policy
 * (institutional rules, no personal data).
 */
export const createPlatformStorage = ({ root, fsImpl = fs } = {}) => ({
  ledger: createFileStorage({ dir: path.join(root, 'ledger'), fsImpl }),
  records: createFileStorage({ dir: path.join(root, 'records'), fsImpl }),
  policy: createFileStorage({ dir: path.join(root, 'policy'), fsImpl }),
  failed() { return this.ledger.failed || this.records.failed || this.policy.failed },
  /** Clears the failure only when every directory accepts a write again. */
  recover() {
    const results = [this.ledger.recover(), this.records.recover(), this.policy.recover()]
    return results.every(Boolean)
  },
})
