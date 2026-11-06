import { createPrivateKey, createPublicKey, sign as cryptoSign } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'

/**
 * The tool's own signing key for LTI 1.3 (deep-linking responses, client assertions for the LMS token endpoint).
 * The private key is held here and nowhere else: it is read once from the environment (a deployment fills it
 * from the secret store), kept in a closure, and never returned, logged or stored. Only public keys are stored
 * (lti-tool-keys-v1) and published at a stable address as a key set.
 *
 * Rotation adds before it retires. Starting the server with a new key and a new key id makes the new key the
 * signing key and keeps the previous public key published for an overlap (seven days by default), so an LMS that
 * cached the old key set still verifies what was signed with the old key. After the overlap the old key is dropped
 * from the set. The same key id with a different key is refused: a key id names one key for good.
 */
export const LTI_TOOL_KEYS_KEY = 'lti-tool-keys-v1'
export const LTI_KEY_OVERLAP_SECONDS = 7 * 24 * 60 * 60
const KEY_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

export class LtiKeyError extends Error {
  constructor(message, code = 'LTI_KEY_INVALID') {
    super(message)
    this.name = 'LtiKeyError'
    this.code = code
  }
}

const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')

export const createLtiToolKeys = ({
  storage, key = LTI_TOOL_KEYS_KEY, privateKeyPem, keyId, overlapSeconds = LTI_KEY_OVERLAP_SECONDS, now = () => new Date().toISOString(), audit = null,
} = {}) => {
  if (!storage) throw new TypeError('createLtiToolKeys needs storage.')
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) throw new LtiKeyError('The tool key id must be 1 to 64 letters, digits, dots, dashes or underscores.')
  let privateKey
  let publicJwk
  try {
    privateKey = createPrivateKey(String(privateKeyPem).replace(/\\n/g, '\n'))
    if (privateKey.asymmetricKeyType !== 'rsa' || (privateKey.asymmetricKeyDetails?.modulusLength || 0) < 2048) throw new Error('weak')
    const { kty, n, e } = createPublicKey(privateKey).export({ format: 'jwk' })
    publicJwk = { kty, n, e, kid: keyId, use: 'sig', alg: 'RS256' }
  } catch {
    // The message never carries any part of the key.
    throw new LtiKeyError('The tool private key must be an RSA key of at least 2048 bits in PEM form.')
  }

  const load = () => {
    const raw = storage.getItem(key)
    if (raw === null || raw === undefined) return []
    let parsed
    try { parsed = JSON.parse(raw) } catch { throw new LtiKeyError('The tool key store is unreadable. Restore it from backup before starting.', 'LTI_KEY_STORE_CORRUPT') }
    if (!Array.isArray(parsed)) throw new LtiKeyError('The tool key store is not in the expected shape.', 'LTI_KEY_STORE_CORRUPT')
    return parsed
  }
  const at = () => Date.parse(now())
  let keys = load()

  const sameKey = (a, b) => a.n === b.n && a.e === b.e
  const existing = keys.find((item) => item.jwk?.kid === keyId)
  if (existing && !sameKey(existing.jwk, publicJwk)) throw new LtiKeyError('That tool key id already names a different key. Use a new key id for a new key.', 'LTI_KEY_ID_REUSED')
  const changed = []
  if (!existing || existing.state !== 'active') {
    const stamp = now()
    keys = keys.map((item) => (item.state === 'active' && item.jwk.kid !== keyId
      ? { ...item, state: 'retiring', retireAt: new Date(at() + overlapSeconds * 1000).toISOString() }
      : item))
    if (existing) keys = keys.map((item) => (item.jwk.kid === keyId ? { ...item, state: 'active', retireAt: null } : item))
    else keys = [...keys, { jwk: publicJwk, state: 'active', addedAt: stamp, retireAt: null }]
    changed.push(existing ? 'reactivated' : 'added')
  }
  // Drop keys whose overlap has ended; nothing signed with them can be expected to verify any more.
  const before = keys.length
  keys = keys.filter((item) => item.state === 'active' || !item.retireAt || Date.parse(item.retireAt) > at())
  if (keys.length !== before) changed.push('retired')
  if (changed.length || !existing) storage.setItem(key, JSON.stringify(keys))
  if (changed.length) audit?.append?.({ event: createEvent({ type: 'lti.tool_key.rotated', at: now(), actor: { kind: 'system', id: 'startup' }, entityRefs: [{ type: 'lti-tool-key', id: keyId }], payload: { changes: changed } }) })

  const published = () => keys.filter((item) => item.state === 'active' || !item.retireAt || Date.parse(item.retireAt) > at()).map((item) => ({ ...item.jwk }))

  return {
    /** The key set to publish: the signing key first, then any previous key still within its overlap. */
    jwks: () => ({ keys: published().sort((a) => (a.kid === keyId ? -1 : 1)) }),
    activeKeyId: () => keyId,
    /** Key ids and dates only; no key material. */
    status: () => ({ activeKeyId: keyId, retiring: keys.filter((item) => item.state === 'retiring').map((item) => ({ kid: item.jwk.kid, retireAt: item.retireAt })) }),
    /** A compact RS256 token signed with the active key. The caller supplies the claims; nothing is added but the header. */
    signJwt(claims) {
      if (!claims || typeof claims !== 'object' || Array.isArray(claims)) throw new LtiKeyError('Claims must be an object.')
      const head = `${b64({ alg: 'RS256', typ: 'JWT', kid: keyId })}.${b64(claims)}`
      return `${head}.${cryptoSign('sha256', Buffer.from(head), privateKey).toString('base64url')}`
    },
  }
}

/** The tool key settings from the environment, or null when none is set (LTI is then off). Half set is an error. Nothing is parsed or logged here. */
export const ltiToolKeySettingsFromEnvironment = (env = process.env) => {
  const privateKeyPem = String(env.PLATFORM_LTI_TOOL_PRIVATE_KEY ?? '').trim()
  const keyId = String(env.PLATFORM_LTI_TOOL_KEY_ID ?? '').trim()
  if (!privateKeyPem && !keyId) return null
  if (!privateKeyPem || !keyId) throw new LtiKeyError('LTI is half set up: PLATFORM_LTI_TOOL_PRIVATE_KEY and PLATFORM_LTI_TOOL_KEY_ID must both be given.')
  return { privateKeyPem, keyId }
}
