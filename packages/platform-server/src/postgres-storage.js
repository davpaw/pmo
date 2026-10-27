import { STORAGE_KEY_PATTERN } from './file-storage.js'

/**
 * Postgres behind the same `getItem` / `setItem` / `withLock` interface as the
 * file store (docs/EVENT-STORE-PLAN.md, "Interface requirements for any durable
 * store"), so the event store, audit log, proposals and policies are unchanged.
 *
 * The adapter talks to a synchronous `connection` (`query(sql, params)` returns
 * `{ rows }`; see sync-connection.js), which keeps the interface synchronous.
 * It uses standard SQL and the `pg` wire protocol only.
 *
 * What it guarantees, and how:
 * - Keys keep the file store's restricted alphabet and are bound as
 *   parameters, never joined into SQL.
 * - A write is one statement: it is stored whole or not at all.
 * - `withLock(key, fn)` runs `fn` in a transaction that first takes a
 *   transaction-scoped advisory lock on the store and key, so a read-modify-
 *   write (the audit chain head) is exclusive across every instance, with a
 *   bounded wait. If `fn` throws, its writes are rolled back as well.
 * - A failed write is remembered in `failed`, as the file store does, and the
 *   server stops accepting changes until `recover()` proves the database
 *   writes again.
 * - Three stores (ledger, records, policy) share one table, separated by the
 *   `store` column. Nothing here deletes history: `removeItem` removes a key,
 *   as the file store does; the audit chain itself lives in the ledger value.
 */
// One college per deployment (see tenancy.js): platform_kv has no tenant column, so one database holds one college.
export const MIGRATIONS = Object.freeze([
  {
    id: '0001-platform-kv',
    sql: `CREATE TABLE IF NOT EXISTS platform_kv (
  store text NOT NULL,
  key text NOT NULL,
  value text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  updated_at text NOT NULL,
  PRIMARY KEY (store, key)
)`,
  },
])

const SQL = Object.freeze({
  migrationsTable: 'CREATE TABLE IF NOT EXISTS platform_migrations (id text PRIMARY KEY, applied_at text NOT NULL)',
  applied: 'SELECT id FROM platform_migrations ORDER BY id',
  record: 'INSERT INTO platform_migrations (id, applied_at) VALUES ($1, $2)',
  get: 'SELECT value FROM platform_kv WHERE store = $1 AND key = $2',
  set: 'INSERT INTO platform_kv (store, key, value, updated_at) VALUES ($1, $2, $3, $4) ON CONFLICT (store, key) DO UPDATE SET value = EXCLUDED.value, version = platform_kv.version + 1, updated_at = EXCLUDED.updated_at',
  remove: 'DELETE FROM platform_kv WHERE store = $1 AND key = $2',
  keys: 'SELECT key FROM platform_kv WHERE store = $1 ORDER BY key',
  lock: 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
})

const LOCK_TIMEOUT = '55P03'
const MIGRATION_LOCK = 'platform-migrations'

const createSession = ({ connection, lockWaitMs, onCommitFailure }) => {
  const held = new Set()
  let open = false
  const query = (sql, params = []) => connection.query(sql, params).rows

  /** Runs `fn` holding the named advisory lock, inside one transaction. */
  const exclusive = (name, fn) => {
    if (held.has(name)) return fn() // already inside this lock
    const nested = open
    if (!nested) {
      query('BEGIN')
      open = true
    }
    try {
      if (!nested) query(`SET LOCAL lock_timeout = '${Math.trunc(lockWaitMs)}ms'`)
      query(SQL.lock, [name])
      held.add(name)
      const result = fn()
      if (!nested) {
        try { query('COMMIT') } catch (error) { onCommitFailure(error); throw error }
      }
      return result
    } catch (error) {
      if (!nested) { try { query('ROLLBACK') } catch { /* the connection is already failing */ } }
      throw error
    } finally {
      if (!nested) open = false
      held.delete(name)
    }
  }
  return { query, exclusive }
}

const createKeyValueStore = ({ session, store, now }) => {
  const check = (key) => {
    if (!STORAGE_KEY_PATTERN.test(String(key))) throw new RangeError(`Invalid storage key: ${JSON.stringify(String(key).slice(0, 40))}`)
    return String(key)
  }
  const storage = {
    failed: null,
    withLock(key, fn) {
      const name = `${store}:${check(key)}`
      try {
        return session.exclusive(name, fn)
      } catch (error) {
        if (error?.code === LOCK_TIMEOUT) throw new Error(`Timed out waiting for the ${key} lock.`)
        throw error
      }
    },
    getItem(key) {
      const rows = session.query(SQL.get, [store, check(key)])
      return rows.length ? rows[0].value : null
    },
    setItem(key, value) {
      const safe = check(key)
      try {
        session.query(SQL.set, [store, safe, String(value), now()])
      } catch (error) {
        storage.failed = error
        throw error
      }
    },
    removeItem(key) {
      session.query(SQL.remove, [store, check(key)])
    },
    /** Prove the database writes again, then clear the failure. Returns true when cleared. */
    recover() {
      const before = storage.failed
      try {
        storage.setItem('probe', now())
        storage.failed = null
        return true
      } catch {
        storage.failed = before || storage.failed
        return false
      }
    },
    keys: () => session.query(SQL.keys, [store]).map((row) => row.key),
  }
  return storage
}

/** Applies any migration not yet recorded, once, even when several instances start together. */
export const migratePostgres = ({ connection, lockWaitMs = 5_000, now = () => new Date().toISOString() } = {}) => {
  const session = createSession({ connection, lockWaitMs, onCommitFailure: () => {} })
  session.query(SQL.migrationsTable)
  const applied = []
  session.exclusive(MIGRATION_LOCK, () => {
    const done = new Set(session.query(SQL.applied).map((row) => row.id))
    for (const migration of MIGRATIONS) {
      if (done.has(migration.id)) continue
      session.query(migration.sql)
      session.query(SQL.record, [migration.id, now()])
      applied.push(migration.id)
    }
  })
  return applied
}

const assertMigrated = (session) => {
  let done
  try {
    done = new Set(session.query(SQL.applied).map((row) => row.id))
  } catch (error) {
    if (error?.code === '42P01' || /no such table/i.test(String(error?.message))) {
      throw new Error('The database has not been migrated. Run the platform migrations before starting the server.')
    }
    throw error
  }
  const missing = MIGRATIONS.filter((migration) => !done.has(migration.id)).map((migration) => migration.id)
  if (missing.length) throw new Error(`The database is missing migrations: ${missing.join(', ')}.`)
}

/**
 * Same shape as createPlatformStorage: ledger (append-only history, auditor
 * readable), records (personal and academic data) and policy (institutional
 * rules). By default the schema must already exist (the application role needs
 * no schema rights); pass `migrate: true` to apply it first.
 */
export const createPlatformPostgresStorage = ({ connection, migrate = false, lockWaitMs = 5_000, now = () => new Date().toISOString() } = {}) => {
  if (!connection || typeof connection.query !== 'function') throw new TypeError('createPlatformPostgresStorage needs a connection.')
  if (migrate) migratePostgres({ connection, lockWaitMs, now })
  const stores = {}
  const session = createSession({
    connection,
    lockWaitMs,
    onCommitFailure: (error) => { for (const store of Object.values(stores)) if (store?.setItem) store.failed = error },
  })
  assertMigrated(session)
  Object.assign(stores, {
    ledger: createKeyValueStore({ session, store: 'ledger', now }),
    records: createKeyValueStore({ session, store: 'records', now }),
    policy: createKeyValueStore({ session, store: 'policy', now }),
  })
  return {
    kind: 'postgres',
    ...stores,
    /** Offline import: one transaction across all stores, blocking even writers that do not take advisory locks. */
    withMigrationTransaction(fn) {
      return session.exclusive('platform-file-store-import', () => {
        session.query('LOCK TABLE platform_kv IN SHARE ROW EXCLUSIVE MODE')
        return fn()
      })
    },
    failed() { return this.ledger.failed || this.records.failed || this.policy.failed },
    /** Clears the failure only when every store accepts a write again. */
    recover() {
      const results = [this.ledger.recover(), this.records.recover(), this.policy.recover()]
      return results.every(Boolean)
    },
    close() { connection.close?.() },
  }
}
