import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { isLocalMode } from './dev-tokens.js'

/**
 * Records encrypted at rest (step 3.5.11).
 *
 * The records store (people's personal and academic data) is encrypted before it reaches the file or Postgres store,
 * so a copied data directory, a database dump or a backup is unreadable without the key. Each value is sealed with
 * AES-256-GCM under the active record key, with a fresh 96-bit nonce, and bound to its store and storage key as
 * additional data, so a sealed value moved to another key or store does not open. The sealed form is
 *
 *   hedrec1:<key id>:<nonce>:<tag>:<ciphertext>        (base64url parts)
 *
 * Keys come from the college's secret store into the environment; setup records only their vault references
 * (setup-orchestrator record-encryption adapter):
 *   HIGHERED_RECORD_KEY            <key id>:<32 bytes, base64>   the key new values are sealed with
 *   HIGHERED_RECORD_KEYS_RETIRED   <key id>:<base64>,...         earlier keys, used only to open values sealed under them
 *
 * Rotation without downtime: make a new key active and move the old one to the retired list, then restart. At start
 * the server re-seals every value under the active key (and seals any value still in clear), one value at a time
 * under that value's lock, while every instance can still open both. When the sweep reports nothing left under the
 * old key, keep the old key retired for as long as backups sealed with it are kept: a backup restores only with the
 * keys that sealed it. A value under a key that is not configured (a lost key) stops the start with the ids it needs;
 * nothing is overwritten, so restoring the key or the backup recovers it.
 *
 * Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server does not start without
 * a record key. In local mode a missing key only warns and records stay in clear, unless the store already holds
 * sealed values, which then need the key.
 */
export const RECORD_KEY_ENV = 'HIGHERED_RECORD_KEY'
export const RETIRED_RECORD_KEYS_ENV = 'HIGHERED_RECORD_KEYS_RETIRED'
export const SEALED_PREFIX = 'hedrec1:'
export const RECORD_KEY_BYTES = 32
export const RECORD_KEY_ID = /^[a-z0-9][a-z0-9._-]{0,39}$/
/** The storage key the stores write to prove they are writable again (recover()); it holds no record. */
const PROBE_KEY = 'probe'
/** The stores sealed with the record key: the records, and the audit ledger that holds person identifiers. */
const SEALED_STORES = Object.freeze(['records', 'ledger'])
const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12

export class RecordKeyError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RecordKeyError'
    this.code = code
  }
}

const b64url = (buffer) => Buffer.from(buffer).toString('base64url')
const fromB64url = (text) => Buffer.from(text, 'base64url')

/** Reads `<id>:<base64 key>`. The key text never appears in an error. */
export const parseRecordKey = (text, label = RECORD_KEY_ENV) => {
  const value = String(text ?? '').trim()
  const colon = value.indexOf(':')
  const id = colon > 0 ? value.slice(0, colon) : ''
  if (!RECORD_KEY_ID.test(id)) throw new RecordKeyError('RECORD_KEY_INVALID', `${label} is <key id>:<base64 key>, with a key id of lower-case letters, digits, dots, dashes or underscores.`)
  const encoded = value.slice(colon + 1)
  const key = /^[A-Za-z0-9+/_-]+={0,2}$/.test(encoded) ? Buffer.from(encoded, encoded.includes('-') || encoded.includes('_') ? 'base64url' : 'base64') : Buffer.alloc(0)
  if (key.length !== RECORD_KEY_BYTES) throw new RecordKeyError('RECORD_KEY_INVALID', `${label} (${id}) must hold exactly ${RECORD_KEY_BYTES} random bytes, base64 encoded.`)
  return { id, key }
}

/**
 * A keyring: the active key seals, every key opens. Key bytes stay inside the closure; the keyring describes itself
 * by key ids only.
 */
export const createRecordKeyring = ({ active, retired = [] } = {}) => {
  if (!active?.id || !Buffer.isBuffer(active.key)) throw new RecordKeyError('RECORD_KEY_MISSING', 'A record keyring needs an active key.')
  const keys = new Map()
  for (const item of [active, ...retired]) {
    if (!RECORD_KEY_ID.test(String(item?.id)) || !Buffer.isBuffer(item.key) || item.key.length !== RECORD_KEY_BYTES) throw new RecordKeyError('RECORD_KEY_INVALID', `Record key ${String(item?.id).slice(0, 40)} is not ${RECORD_KEY_BYTES} bytes with a valid id.`)
    if (keys.has(item.id)) throw new RecordKeyError('RECORD_KEY_DUPLICATE', `Record key id ${item.id} is listed twice; every key has its own id.`)
    keys.set(item.id, Buffer.from(item.key))
  }
  const describe = () => ({ activeKeyId: active.id, retiredKeyIds: retired.map((item) => item.id) })
  return Object.freeze({
    activeKeyId: active.id,
    ids: () => [...keys.keys()],
    has: (id) => keys.has(id),
    seal(plaintext, context) {
      const nonce = randomBytes(NONCE_BYTES)
      const cipher = createCipheriv(ALGORITHM, keys.get(active.id), nonce)
      cipher.setAAD(Buffer.from(context, 'utf8'))
      const sealed = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()])
      return `${SEALED_PREFIX}${active.id}:${b64url(nonce)}:${b64url(cipher.getAuthTag())}:${b64url(sealed)}`
    },
    open(value, context) {
      const parts = sealedParts(value)
      if (!parts) throw new RecordKeyError('RECORD_SEAL_INVALID', 'A stored record is not in the sealed form.')
      const key = keys.get(parts.keyId)
      if (!key) throw new RecordKeyError('RECORD_KEY_UNKNOWN', `A stored record is sealed under key ${parts.keyId}, which is not configured. Add it to ${RETIRED_RECORD_KEYS_ENV}, or restore from a backup.`)
      try {
        const decipher = createDecipheriv(ALGORITHM, key, fromB64url(parts.nonce))
        decipher.setAAD(Buffer.from(context, 'utf8'))
        decipher.setAuthTag(fromB64url(parts.tag))
        return Buffer.concat([decipher.update(fromB64url(parts.ciphertext)), decipher.final()]).toString('utf8')
      } catch {
        throw new RecordKeyError('RECORD_SEAL_BROKEN', `A stored record sealed under key ${parts.keyId} does not open: it was changed, moved from another key or store, or the key is wrong.`)
      }
    },
    toJSON: describe,
    [Symbol.for('nodejs.util.inspect.custom')]: describe,
  })
}

/** The keyring from the environment, or null when no record key is set. */
export const keyringFromEnvironment = (env = {}) => {
  const activeText = String(env[RECORD_KEY_ENV] ?? '').trim()
  const retiredText = String(env[RETIRED_RECORD_KEYS_ENV] ?? '').trim()
  if (!activeText) {
    if (retiredText) throw new RecordKeyError('RECORD_KEY_MISSING', `${RETIRED_RECORD_KEYS_ENV} is set but ${RECORD_KEY_ENV} is not: retired keys only open records, so an active key is needed too.`)
    return null
  }
  const retired = retiredText ? retiredText.split(',').map((item) => parseRecordKey(item, RETIRED_RECORD_KEYS_ENV)) : []
  return createRecordKeyring({ active: parseRecordKey(activeText), retired })
}

/** The parts of a sealed value, or null when the value is not sealed. */
export const sealedParts = (value) => {
  if (typeof value !== 'string' || !value.startsWith(SEALED_PREFIX)) return null
  const parts = value.slice(SEALED_PREFIX.length).split(':')
  if (parts.length !== 4 || !RECORD_KEY_ID.test(parts[0]) || parts.slice(1).some((part) => !/^[A-Za-z0-9_-]*$/.test(part))) return null
  return { keyId: parts[0], nonce: parts[1], tag: parts[2], ciphertext: parts[3] }
}
export const isSealed = (value) => sealedParts(value) !== null

const contextFor = (scope, key) => `highered-record:${scope}:${key}`
/** Open one sealed value read straight from a store (a backup, or a migration source). */
export const openSealedRecord = (keyring, scope, key, value) => keyring.open(value, contextFor(scope, key))

/**
 * The records store with sealing applied: values are sealed on write and opened on read. A value in clear is refused
 * (RECORD_NOT_SEALED) unless `allowClear` is set, because a clear value could have been put there by anyone who can
 * write the store. Locks, keys, failure state and recovery are the store's own.
 */
export const createSealedStorage = (inner, keyring, { scope = 'records', allowClear = false } = {}) => {
  if (!inner?.getItem || !inner?.setItem) throw new TypeError('createSealedStorage needs a store with getItem and setItem.')
  if (!keyring?.seal) throw new TypeError('createSealedStorage needs a record keyring.')
  const sealed = {
    get failed() { return inner.failed },
    set failed(value) { inner.failed = value },
    withLock: (key, fn) => inner.withLock(key, fn),
    getItem(key) {
      const raw = inner.getItem(key)
      if (raw === null || raw === undefined) return raw
      if (!isSealed(raw)) {
        if (allowClear || key === PROBE_KEY) return raw
        throw new RecordKeyError('RECORD_NOT_SEALED', `The ${scope} store holds a value in clear under ${key}; restart so the start-up sweep seals it, or restore from a backup.`)
      }
      return keyring.open(raw, contextFor(scope, key))
    },
    setItem(key, value) {
      inner.setItem(key, keyring.seal(String(value), contextFor(scope, key)))
    },
    removeItem: (key) => inner.removeItem(key),
    recover: () => inner.recover(),
    keys: () => inner.keys().filter((key) => key !== PROBE_KEY),
    sealing: Object.freeze({ scope, activeKeyId: keyring.activeKeyId }),
  }
  return sealed
}

/** How the values of a store are held: counts by key id, values in clear, and the keys of values whose key is not configured. */
export const sealingStatus = (inner, keyring = null) => {
  const byKey = {}
  let clear = 0
  const unknown = []
  for (const key of inner.keys()) {
    if (key === PROBE_KEY) continue
    const raw = inner.getItem(key)
    if (raw === null || raw === undefined) continue
    const parts = sealedParts(raw)
    if (!parts) { clear += 1; continue }
    byKey[parts.keyId] = (byKey[parts.keyId] ?? 0) + 1
    if (keyring && !keyring.has(parts.keyId)) unknown.push(key)
  }
  return { byKey, clear, unknown, sealed: Object.values(byKey).reduce((sum, n) => sum + n, 0) }
}

/**
 * Seal every value in clear and re-seal every value under a retired key with the active key. Each value is changed
 * under its own lock, so other instances keep reading and writing. Values under a key that is not configured are
 * left untouched and listed. With `dryRun` nothing is written.
 * @returns {{ sealed: number, resealed: number, current: number, unknown: string[], dryRun: boolean }}
 */
export const resealRecords = (inner, keyring, { scope = 'records', dryRun = false } = {}) => {
  const out = { sealed: 0, resealed: 0, current: 0, unknown: [], dryRun }
  for (const key of inner.keys()) {
    if (key === PROBE_KEY) continue
    const step = () => {
      const raw = inner.getItem(key)
      if (raw === null || raw === undefined) return
      const parts = sealedParts(raw)
      const context = contextFor(scope, key)
      if (!parts) {
        out.sealed += 1
        if (!dryRun) inner.setItem(key, keyring.seal(raw, context))
      } else if (!keyring.has(parts.keyId)) out.unknown.push(key)
      else if (parts.keyId !== keyring.activeKeyId) {
        out.resealed += 1
        // Opening first proves the value is intact before it is replaced.
        const plaintext = keyring.open(raw, context)
        if (!dryRun) inner.setItem(key, keyring.seal(plaintext, context))
      } else out.current += 1
    }
    if (dryRun || !inner.withLock) step()
    else inner.withLock(key, step)
  }
  return out
}

/** What setup and operators are told about the record key, stated once. */
export const RECORD_KEY_ROUTINE = `Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server refuses to start without ${RECORD_KEY_ENV}. At start it seals any record still in clear and re-seals records under a retired key with the active key, one record at a time under its lock. A record sealed under a key that is not configured stops the start and is never overwritten.`

/**
 * Whether the server may start without a record key, like auditKeyPolicy: local mode warns, anywhere else is refused.
 * @returns {{ local: boolean, set: boolean, problems: string[], warning: string | null }}
 */
export const recordKeyPolicy = ({ env = {}, host = '127.0.0.1' } = {}) => {
  const local = isLocalMode({ env, host })
  const set = String(env[RECORD_KEY_ENV] ?? '').trim() !== ''
  if (set) return { local, set, problems: [], warning: null }
  if (local) return { local, set, problems: [], warning: `${RECORD_KEY_ENV} is not set: records are stored in clear, which is acceptable only on a developer's machine.` }
  return {
    local,
    set,
    problems: [`${RECORD_KEY_ENV} is required when this is not local mode (NODE_ENV "production" or a PLATFORM_HOST that is not loopback): people's records are encrypted at rest with it. Set it from your secret store as <key id>:<32 random bytes, base64>; setup records its vault reference.`],
    warning: null,
  }
}

/**
 * Applies the record key to an opened platform store: refuses a start the policy refuses, seals and re-seals the
 * records store, and replaces `storage.records` with the sealed view. Returns what happened, by counts and key ids.
 */
export const applyRecordEncryption = (storage, { env = {}, host = env.PLATFORM_HOST || '127.0.0.1' } = {}) => {
  const policy = recordKeyPolicy({ env, host })
  if (policy.problems.length) throw new RecordKeyError('RECORD_KEY_REQUIRED', policy.problems[0])
  const keyring = keyringFromEnvironment(env)
  // The audit ledger holds person identifiers (an actor id, a person id in entityRefs), so it is sealed under the same key (step 7.10.54).
  // The hash chain and signed checkpoints are computed over the plain entries before they are stored; the sealed form is only what is
  // written, and every read opens it first, so verification checks the plain chain.
  const stores = SEALED_STORES.filter((scope) => storage[scope])
  if (!keyring) {
    for (const scope of stores) {
      const status = sealingStatus(storage[scope])
      if (status.sealed) throw new RecordKeyError('RECORD_KEY_REQUIRED', `The ${scope} store holds ${status.sealed} sealed record(s) (key ${Object.keys(status.byKey).join(', ')}), so ${RECORD_KEY_ENV} is needed to open them. Restore the key; nothing was changed.`)
    }
    return { encrypted: false, warning: policy.warning, sweep: null, ledgerSweep: null }
  }
  const sweeps = {}
  for (const scope of stores) {
    sweeps[scope] = resealRecords(storage[scope], keyring, { scope })
    if (sweeps[scope].unknown.length) {
      const ids = Object.keys(sealingStatus(storage[scope], keyring).byKey).filter((id) => !keyring.has(id))
      throw new RecordKeyError('RECORD_KEY_UNKNOWN', `${sweeps[scope].unknown.length} ${scope === 'ledger' ? 'audit ledger' : 'record'}(s) are sealed under key(s) ${ids.join(', ')}, which are not configured. Add them to ${RETIRED_RECORD_KEYS_ENV}, or restore from a backup; nothing was overwritten.`)
    }
  }
  for (const scope of stores) storage[scope] = createSealedStorage(storage[scope], keyring, { scope })
  return { encrypted: true, activeKeyId: keyring.activeKeyId, retiredKeyIds: keyring.toJSON().retiredKeyIds, warning: null, sweep: sweeps.records ?? null, ledgerSweep: sweeps.ledger ?? null }
}
