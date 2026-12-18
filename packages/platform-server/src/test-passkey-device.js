import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'

/**
 * A software stand-in for a phone or laptop's passkey: it makes real WebAuthn registration and sign-in answers
 * (a "none" attestation, an ES256 key, signatures over the authenticator data and client data), so the server's
 * checks run exactly as they would with a device. It is a test helper only and is never loaded by the platform.
 * The options let a test make the answers a hostile or broken device would: a wrong origin, a wrong relying-party
 * id, a missing user-verification flag, or a counter that goes backwards.
 */
const sha256 = (value) => createHash('sha256').update(value).digest()

const head = (major, length) => (length < 24 ? Buffer.from([(major << 5) | length]) : length < 256 ? Buffer.from([(major << 5) | 24, length]) : Buffer.from([(major << 5) | 25, length >> 8, length & 255]))
/** Just enough CBOR for an attestation object and a COSE key: integers, byte strings, text strings and maps. */
const cbor = (value) => {
  if (Number.isInteger(value)) return value >= 0 ? head(0, value) : head(1, -1 - value)
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value])
  if (typeof value === 'string') { const bytes = Buffer.from(value); return Buffer.concat([head(3, bytes.length), bytes]) }
  if (Array.isArray(value)) return Buffer.concat([head(5, value.length), ...value.flatMap(([key, item]) => [cbor(key), cbor(item)])])
  throw new TypeError('unsupported CBOR value')
}

export const createPasskeyDevice = ({ rpId = 'localhost', origin = 'http://localhost:8787' } = {}) => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = publicKey.export({ format: 'jwk' })
  const credentialId = randomBytes(32)
  const cose = cbor([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]])
  const counterBytes = (value) => Buffer.from([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255])
  const flags = ({ verified = true, attested = false } = {}) => 0x01 | (verified ? 0x04 : 0) | (attested ? 0x40 : 0)
  const clientData = (type, challenge, originOverride) => Buffer.from(JSON.stringify({ type, challenge, origin: originOverride ?? origin, crossOrigin: false }))

  return {
    credentialId: credentialId.toString('base64url'),
    /** The answer to a registration request (navigator.credentials.create). */
    create(options, { origin: originOverride, rpId: rpIdOverride, verified = true, counter = 0 } = {}) {
      const authData = Buffer.concat([sha256(rpIdOverride ?? rpId), Buffer.from([flags({ verified, attested: true })]), counterBytes(counter), Buffer.alloc(16), Buffer.from([credentialId.length >> 8, credentialId.length & 255]), credentialId, cose])
      return {
        id: credentialId.toString('base64url'), rawId: credentialId.toString('base64url'), type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {},
        response: {
          clientDataJSON: clientData('webauthn.create', options.challenge, originOverride).toString('base64url'),
          attestationObject: cbor([['fmt', 'none'], ['attStmt', []], ['authData', authData]]).toString('base64url'),
          transports: ['internal'],
        },
      }
    },
    /** The answer to a sign-in request (navigator.credentials.get). */
    get(options, { origin: originOverride, rpId: rpIdOverride, verified = true, counter = 1, challenge } = {}) {
      const authData = Buffer.concat([sha256(rpIdOverride ?? rpId), Buffer.from([flags({ verified })]), counterBytes(counter)])
      const data = clientData('webauthn.get', challenge ?? options.challenge, originOverride)
      const signature = sign('sha256', Buffer.concat([authData, sha256(data)]), { key: privateKey, dsaEncoding: 'der' })
      return {
        id: credentialId.toString('base64url'), rawId: credentialId.toString('base64url'), type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {},
        response: { clientDataJSON: data.toString('base64url'), authenticatorData: authData.toString('base64url'), signature: signature.toString('base64url') },
      }
    },
  }
}
