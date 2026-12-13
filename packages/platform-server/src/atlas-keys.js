import { createTokenAuthenticator } from './auth.js'
import { isLocalMode } from './dev-tokens.js'
import { AUTH_CONTEXT, withAuthContext } from './auth-context.js'
import { ATLAS_KEY_STORE, atlasKeyEntryErrors } from '../../../src/contracts/atlas-access.js'

/** Hash-only person-bound credential registry. Provisioning is server/operator owned. */
export const createAtlasKeys = ({ storage, now = () => new Date().toISOString(), env = process.env }) => {
  const load = () => {
    const raw = storage.getItem(ATLAS_KEY_STORE)
    if (raw == null) return { version: 1, entries: [] }
    const value = JSON.parse(raw)
    if (value.version !== 1 || !Array.isArray(value.entries) || value.entries.some(row => atlasKeyEntryErrors(row).length)) throw Error('Atlas key registry is invalid; restore its verified configuration.')
    return value
  }
  const live = row => (!row.localDemo || isLocalMode({ env, host: env.PLATFORM_HOST || '127.0.0.1' })) && !row.revokedAt && Date.parse(row.expiresAt) > Date.parse(now())
  return {
    authenticate(headers) {
      const actor = createTokenAuthenticator({ entries: load().entries.filter(live), now }).authenticate(headers)
      return actor ? withAuthContext({ ...actor }, { ...actor[AUTH_CONTEXT], atlasRegistry: true }) : null
    },
    active: credentialId => load().entries.some(row => row.credentialId === credentialId && live(row)),
    install(entry) {
      if (atlasKeyEntryErrors(entry).length) throw Error('Invalid Atlas credential metadata.')
      const run = () => {
        const value = load()
        value.entries.forEach(row => { if (row.actor.id === entry.actor.id && !row.revokedAt) row.revokedAt = now() })
        value.entries.push(entry)
        storage.setItem(ATLAS_KEY_STORE, JSON.stringify(value))
        if (storage.failed) throw Error('Atlas credential could not be saved.')
      }
      return storage.withLock ? storage.withLock(ATLAS_KEY_STORE, run) : run()
    },
  }
}
