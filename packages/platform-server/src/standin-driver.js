import { DatabaseSync } from 'node:sqlite'

/**
 * A stand-in for Postgres, for tests and offline work. It runs the same SQL the
 * adapter sends to Postgres on SQLite (a file shared between processes), so the
 * adapter's statements, transactions and cross-process locking are exercised
 * without a database server.
 *
 * What it maps:
 * - `BEGIN` becomes `BEGIN IMMEDIATE`, so one writer at a time holds the
 *   database, which is the exclusion `pg_advisory_xact_lock` gives per key;
 * - `pg_advisory_xact_lock` and `SET LOCAL` are accepted and do nothing;
 * - `$1` placeholders become `?1`;
 * - a busy database past the wait is reported with Postgres's lock-timeout
 *   code (55P03).
 *
 * It proves the adapter's logic, not Postgres's behaviour. Run the same suite
 * against a real database before relying on it (HIGHERED_DATABASE_URL).
 */
export default async function connect({ file, busyMs = 5_000 } = {}) {
  if (!file) throw new TypeError('The stand-in database needs a file.')
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout = ${Math.trunc(busyMs)}`)
  return {
    async query(sql, params = []) {
      const text = String(sql).trim()
      try {
        if (/^begin\b/i.test(text)) { db.exec('BEGIN IMMEDIATE'); return { rows: [] } }
        if (/pg_advisory_xact_lock/i.test(text) || /^set\s+local\b/i.test(text) || /^LOCK TABLE platform_kv IN SHARE ROW EXCLUSIVE MODE$/i.test(text)) return { rows: [] }
        const bound = text.replace(/\$(\d+)/g, '?$1')
        if (/^(select|with)\b/i.test(text)) return { rows: db.prepare(bound).all(...params) }
        if (params.length === 0) { db.exec(bound); return { rows: [] } }
        db.prepare(bound).run(...params)
        return { rows: [] }
      } catch (error) {
        if (error?.errcode === 5 || /database is locked/i.test(String(error?.message))) {
          throw Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' })
        }
        throw error
      }
    },
    async end() { db.close() },
  }
}
