/**
 * Driver for managed Postgres (the 3.2.2 decision). Loaded inside the
 * connection worker; it uses the `pg` wire-protocol client and standard SQL
 * only, so the provider can change.
 *
 * `pg` is not yet a declared dependency of this package: adding it changes
 * package.json and package-lock.json, which a step may not do unless it
 * declares them. Until a step does, opening a Postgres connection fails with
 * the message below instead of failing later.
 */
export default async function connect({ url } = {}) {
  let pg
  try {
    pg = await import('pg')
  } catch {
    throw new Error('The pg package is not installed. Add it to @highered/platform-server before using HIGHERED_DATABASE_URL.')
  }
  const { Client } = pg.default || pg
  const client = new Client({
    connectionString: url,
    application_name: 'platform-server',
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
  })
  await client.connect()
  return {
    query: (sql, params) => client.query(sql, params),
    end: () => client.end(),
  }
}
