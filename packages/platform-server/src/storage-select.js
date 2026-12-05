import { bindInstitutionStore, institutionFromEnvironment } from './institution-binding.js'
import { createPlatformStorage } from './file-storage.js'
import { createPlatformPostgresStorage } from './postgres-storage.js'
import { MIGRATIONS, migratePostgres } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'
import { applyRecordEncryption } from './record-encryption.js'
import { applyFieldProtection } from './field-protection.js'
import { deliveredDictionary } from '@highered/customer-onboarding'

/**
 * Chooses the durable store. With `HIGHERED_DATABASE_URL` set the platform uses
 * Postgres; without it, the pilot file store under `root` is used, which stays
 * the choice for local demos. The URL is read here and handed to the connection
 * worker only; it never appears in an error, a log or a return value.
 */
// One college per deployment (see tenancy.js): the URL names this college's own database; never point two colleges at one.
export const DATABASE_URL_ENV = 'HIGHERED_DATABASE_URL'
const DEFAULT_DRIVER = new URL('./pg-driver.js', import.meta.url).href
const SCHEME = /^postgres(?:ql)?:\/\//i

export const createPlatformStorageFromEnvironment = ({
  env = process.env, root, fsImpl, driver = DEFAULT_DRIVER, config = {}, migrate = false, timeoutMs, lockWaitMs,
} = {}) => {
  const url = String(env?.[DATABASE_URL_ENV] || '').trim()
  if (!url) return createPlatformStorage({ root, fsImpl })
  if (!SCHEME.test(url)) throw new Error(`${DATABASE_URL_ENV} must be a postgres:// or postgresql:// connection string.`)
  const connection = createSyncConnection({ driver, config: { ...config, url }, timeoutMs })
  try {
    return createPlatformPostgresStorage({ connection, migrate, lockWaitMs })
  } catch (error) {
    connection.close()
    throw error
  }
}

export class StorageStartError extends Error {
  constructor(message) {
    super(message)
    this.name = 'StorageStartError'
  }
}

/** A message that is safe to print: the connection string, whole or in any postgres:// form, is never in it. */
const redact = (message, url) => {
  const text = String(message || 'The store could not be opened.')
  return (url ? text.split(url).join('[connection string]') : text).replace(/postgres(?:ql)?:\/\/\S+/gi, '[connection string]')
}

const urlFrom = (env) => String(env?.[DATABASE_URL_ENV] || '').trim()

/**
 * What the server calls at start. With the URL unset this is the file store as before; with it set it is Postgres,
 * and the server never migrates on its own: a database that has not been migrated stops the start with a message
 * saying so (run `npm run platform:migrate`). A failure comes back as a StorageStartError whose message has no
 * connection string in it.
 *
 * The records store is encrypted at rest with the record key (record-encryption.js, step 3.5.11): outside local mode a
 * missing key stops the start, and at start every record is sealed under the active key. `recordEncryption: false`
 * opens the stores as stored, for the file-store migration, which copies sealed values unchanged. Inside the records
 * store, the columns the data dictionary protects are sealed or hashed with their own keys (field-protection.js, step
 * 3.10.17); `dictionary` defaults to the delivered dictionary of the onboarding entities.
 * @returns {{ storage: object, kind: 'file' | 'postgres', close: () => void, encryption: object | null, protection: object | null }}
 */
export const openPlatformStorage = ({ env = process.env, root, recordEncryption = true, host = env?.PLATFORM_HOST || '127.0.0.1', dictionary = null, ...options } = {}) => {
  const url = urlFrom(env)
  let storage = null
  try {
    const identity = institutionFromEnvironment({ env, host })
    storage = createPlatformStorageFromEnvironment({ env, root, ...options, migrate: false })
    storage.institution = bindInstitutionStore({ storage, identity })
    const encryption = recordEncryption ? applyRecordEncryption(storage, { env, host }) : null
    const protection = recordEncryption ? applyFieldProtection(storage, { env, host, dictionary: dictionary ?? deliveredDictionary() }) : null
    return { storage, institution: storage.institution, kind: url ? 'postgres' : 'file', close: () => storage.close?.(), encryption, protection }
  } catch (error) {
    try { storage?.close?.() } catch { /* already failing */ }
    throw new StorageStartError(redact(error?.message, url))
  }
}

/**
 * Applies the platform's database migrations. Needs the URL; there is nothing to migrate on the file store.
 * @returns {{ applied: string[], total: number }} the migrations applied by this run, and how many exist
 */
export const migratePlatformDatabase = ({ env = process.env, driver = DEFAULT_DRIVER, config = {}, timeoutMs, lockWaitMs } = {}) => {
  const url = urlFrom(env)
  if (!url) throw new StorageStartError(`${DATABASE_URL_ENV} is not set, so there is no database to migrate; the file store needs none.`)
  if (!SCHEME.test(url)) throw new StorageStartError(`${DATABASE_URL_ENV} must be a postgres:// or postgresql:// connection string.`)
  let connection
  try {
    connection = createSyncConnection({ driver, config: { ...config, url }, timeoutMs })
    return { applied: migratePostgres({ connection, lockWaitMs }), total: MIGRATIONS.length }
  } catch (error) {
    throw new StorageStartError(redact(error?.message, url))
  } finally {
    connection?.close()
  }
}
