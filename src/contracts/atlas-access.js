/** Public Atlas authentication metadata. Credential values never belong in this contract. */
export const ATLAS_SESSION_PATH = '/v1/platform/atlas/session'
export const ATLAS_ADMIN_ROLE = 'institution-admin'
export const ATLAS_KEY_STORE = 'atlas-admin-keys-v1'
export const ATLAS_KEY_MAX_LENGTH = 8192
export const ATLAS_LOCAL_KEY_DEFAULT_DAYS = 30
export const ATLAS_LOCAL_KEY_MAX_DAYS = 90
export const atlasLocalKeyDays = (value = ATLAS_LOCAL_KEY_DEFAULT_DAYS) => {
  const days = typeof value === 'number' ? value : /^\d+$/.test(value) ? Number(value) : NaN
  if (!Number.isInteger(days) || days < 1 || days > ATLAS_LOCAL_KEY_MAX_DAYS) throw new TypeError('Use --ttl-days with a whole number from 1 through 90.')
  return days
}
export const atlasKeyHeader = value => typeof value === 'string' && value.length >= 32 && value.length <= ATLAS_KEY_MAX_LENGTH && !/[\s\r\n]/.test(value) ? `Bearer ${value}` : null

/** Activation facts are checked by the institution, never inferred from the Ian display label. */
export const ATLAS_ACCESS_ACTIVATION = Object.freeze({
  role: 'institution-admin',
  sessionRoute: '/v1/platform/atlas/session',
  prerequisites: Object.freeze(['person-bound credential authority', 'current administrator assignment', 'platform session signing', 'healthy published access policy and audit chain', 'HTTPS or approved local loopback proxy']),
  provisioning: 'The institution credential authority issues a bounded person-bound bearer credential. Save only its vault reference in setup; deliver the value directly to its administrator. Verify both positive and denied role cases through the Atlas dialog. Missing authority keeps Atlas closed.',
  rotation: 'Revoke the old credential at its authority and revoke that person’s platform sessions through POST /v1/platform/auth/revoke (approved credential-rotation reason). Issue a replacement and update its vault reference. Confirm the old key and existing Atlas cookie both fail before activation. Local atlas:key rotation automatically revokes earlier registry keys and their Atlas sessions.',
  localLifetime: 'New local Atlas keys are valid for 30 days by default; --ttl-days accepts 1 through 90 whole days. This does not change browser session idle or absolute limits, or general platform bearer-token defaults. Record the expiry and private credential reference. Rotate through a new private file; replacing a working key also ends its existing Atlas sessions.',
  localProvisioning: 'For an explicitly local demo only, run npm --workspace @highered/platform-server run atlas:key -- --local-demo --data-dir <running platform data directory> --out <new private file>. Optionally add --ttl-days <1-90>; the local default is 30 days. The issuer prints the expiry, never the value. Read the owner-only file locally and enter its value in the Atlas dialog. Never put it in chat, a public Vite variable or a setup answer. Production refuses local-demo credentials.',
})
export const atlasAccessActivationErrors = config => [
  ...(!/^vault:\/\/[a-z0-9._-]+(?:\/[a-z0-9._-]+)+$/i.test(config?.credentialReference || '') ? ['Record an administrator credential vault reference, never a value.'] : []),
  ...(['authorityVerified', 'adminRoleVerified', 'sessionSigningVerified', 'policyVerified', 'transportVerified', 'rotationVerified'].filter(key => config?.[key] !== true).map(key => `Confirm ${key} before activating Atlas.`)),
]

/** Authentication infrastructure metadata only; no raw credential field is admitted. */
export const atlasKeyEntryErrors = row => {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return ['A credential metadata entry is required.']
  const allowed = ['credentialId', 'tokenHash', 'actor', 'issuedAt', 'expiresAt', 'revokedAt', 'localDemo']
  const errors = []
  if (Object.keys(row).some(key => !allowed.includes(key))) errors.push('Unrecognized credential metadata field.')
  if (!/^[a-f0-9]{64}$/.test(row.credentialId) || !/^[a-f0-9]{64}$/.test(row.tokenHash)) errors.push('Credential hashes are required.')
  if (!row.actor || typeof row.actor.id !== 'string' || !row.actor.id || !Array.isArray(row.actor.roles) || row.actor.roles.some(role => typeof role !== 'string') || Object.keys(row.actor).some(key => !['id', 'kind', 'roles', 'approvalLimit'].includes(key))) errors.push('A person identifier and role list are required.')
  if (row.actor?.kind !== undefined && row.actor.kind !== 'person') errors.push('The credential must belong to a person.')
  if (row.actor?.approvalLimit !== undefined && !Number.isFinite(row.actor.approvalLimit)) errors.push('Invalid authority metadata.')
  if (![row.issuedAt, row.expiresAt].every(value => typeof value === 'string' && Number.isFinite(Date.parse(value))) || Date.parse(row.expiresAt) <= Date.parse(row.issuedAt)) errors.push('A bounded credential lifetime is required.')
  if (row.revokedAt !== undefined && (typeof row.revokedAt !== 'string' || !Number.isFinite(Date.parse(row.revokedAt)))) errors.push('A revocation timestamp is required.')
  if (row.localDemo !== undefined && typeof row.localDemo !== 'boolean') errors.push('Local demonstration classification must be explicit.')
  return errors
}
