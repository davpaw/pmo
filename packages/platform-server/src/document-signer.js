import { createHmac, timingSafeEqual } from 'node:crypto'

export const MIN_DOCUMENT_KEY_LENGTH = 32

/**
 * A server-held HMAC signer for Records documents. The secret is supplied by
 * the deployment's secret resolver and never leaves this closure.
 */
export const createDocumentSigner = (key, { keyId = 'records-v1' } = {}) => {
  const secret = typeof key === 'string' ? Buffer.from(key, 'utf8') : key
  if (!Buffer.isBuffer(secret) || secret.length < MIN_DOCUMENT_KEY_LENGTH) {
    throw new RangeError(`The document signing key must be at least ${MIN_DOCUMENT_KEY_LENGTH} bytes.`)
  }
  if (!/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(keyId)) throw new TypeError('The document signing key id is invalid.')
  const mac = (payload) => createHmac('sha256', secret).update(String(payload)).digest()
  return Object.freeze({
    sign(payload) { return { keyId, value: mac(payload).toString('base64url') } },
    verify(payload, signature) {
      if (signature?.keyId !== keyId || typeof signature?.value !== 'string') return false
      let supplied
      try { supplied = Buffer.from(signature.value, 'base64url') } catch { return false }
      const expected = mac(payload)
      return supplied.length === expected.length && timingSafeEqual(expected, supplied)
    },
  })
}
