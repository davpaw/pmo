import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Signs audit entries with HMAC-SHA-256. The key must be kept outside the data
 * directory (an environment variable or a secret store): someone who can only
 * write the disk cannot then produce a ledger that verifies.
 */
export const MIN_AUDIT_KEY_LENGTH = 32

export const createAuditSigner = (key) => {
  const secret = typeof key === 'string' ? Buffer.from(key, 'utf8') : key
  if (!Buffer.isBuffer(secret) || secret.length < MIN_AUDIT_KEY_LENGTH) {
    throw new RangeError(`The audit signing key must be at least ${MIN_AUDIT_KEY_LENGTH} bytes.`)
  }
  const mac = (hash) => createHmac('sha256', secret).update(String(hash)).digest()
  return Object.freeze({
    sign: (hash) => mac(hash).toString('hex'),
    verify(hash, signature) {
      if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return false
      return timingSafeEqual(mac(hash), Buffer.from(signature, 'hex'))
    },
  })
}
