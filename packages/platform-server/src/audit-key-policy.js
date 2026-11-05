import { isLocalMode } from './dev-tokens.js'

/**
 * Whether the server may start without the audit signing key (PLATFORM_AUDIT_HMAC_KEY).
 *
 * The key signs every audit entry, so a ledger rewritten by someone who can only write the data directory fails
 * verification. Without it the ledger is hash-chained but not signed, which is acceptable on a developer's machine and
 * not with real student data. The same local-mode test as the development tokens decides: NODE_ENV not "production" and a
 * loopback host may start without the key, with a warning; anywhere else the server does not start.
 *
 * A key that is set but too short is refused by createAuditSigner at start in every mode, so this only decides missing.
 *
 * @returns {{ local: boolean, set: boolean, problems: string[], warning: string | null }}
 */
export const auditKeyPolicy = ({ env = {}, host = '127.0.0.1' } = {}) => {
  const local = isLocalMode({ env, host })
  const set = String(env.PLATFORM_AUDIT_HMAC_KEY ?? '').trim() !== ''
  if (set) return { local, set, problems: [], warning: null }
  if (local) return { local, set, problems: [], warning: 'PLATFORM_AUDIT_HMAC_KEY is not set: the audit ledger is hash-chained but not signed, so a rewrite of the data directory would not be detected.' }
  return {
    local,
    set,
    problems: ['PLATFORM_AUDIT_HMAC_KEY is required when this is not local mode (NODE_ENV "production" or a PLATFORM_HOST that is not loopback): without it a rewrite of the audit ledger would not be detected. Set it from your secret store (at least 32 characters, kept outside the data directory); setup records its vault reference.'],
    warning: null,
  }
}
