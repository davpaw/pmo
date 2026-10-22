import { createPlatformStorage } from './file-storage.js'
import { createPlatformPostgresStorage } from './postgres-storage.js'
import { createSyncConnection } from './sync-connection.js'

/**
 * Chooses the durable store. With `HIGHERED_DATABASE_URL` set the platform uses
 * Postgres; without it, the pilot file store under `root` is used, which stays
 * the choice for local demos. The URL is read here and handed to the connection
 * worker only; it never appears in an error, a log or a return value.
 */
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
