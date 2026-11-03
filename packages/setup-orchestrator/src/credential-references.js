/**
 * Credentials never enter a setup run. A run holds vault:// references only, and a rotation
 * (a different reference for the same credential) is recorded with its date and followed by a
 * prompt to confirm the previous credential was revoked at its source.
 */
const VAULT_REFERENCE = /^vault:\/\/[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)+$/i
const KNOWN_SECRET_SHAPES = [
  /\bsk-[A-Za-z0-9_-]{8,}/,
  /\bATATT[A-Za-z0-9_=-]{8,}/,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{8,}/,
  /\bAKIA[0-9A-Z]{12,}/,
  /\bBearer\s+\S{8,}/i,
  /\beyJ[A-Za-z0-9_-]{10,}\./,
]

/** Prefixes and formats of tokens in common use. Checked for every answer. */
export const looksLikeKnownSecret = (value) => typeof value === 'string' && KNOWN_SECRET_SHAPES.some((shape) => shape.test(value))

/** Also catches a long unbroken mix of letters and digits. Checked for credential answers. */
export const looksLikeRawSecret = (value) => looksLikeKnownSecret(value)
  || (typeof value === 'string' && value.split(/[\s/:@,;=]+/).some((part) => part.length >= 32 && /[A-Za-z]/.test(part) && /\d/.test(part) && !/[._-]/.test(part)))

/** Prompts whose answer is a credential reference, for example scheduler_token_reference. */
export const isCredentialPromptId = (promptId = '') => /(^|_)(client_id|token|tokens|key|secret|password|credential)s?_reference$/.test(promptId)

/** Returns a message, which never repeats the value, or null when the reference is acceptable. */
export const checkCredentialReference = (value) => {
  if (typeof value !== 'string' || !value.trim()) return 'a vault reference is required'
  if (looksLikeRawSecret(value)) return 'this looks like a credential; enter a vault:// reference instead, never the credential'
  if (!value.startsWith('vault://')) return 'must be a vault:// reference; never enter the credential itself'
  if (!VAULT_REFERENCE.test(value)) return 'must look like vault://institution/system/name'
  return null
}

export const revocationPromptId = (promptId) => `${promptId}_revoked`

/** One prompt for each credential that was replaced and whose old value is not yet confirmed revoked. */
export const revocationPrompts = (run, credentials) => credentials
  .filter(({ id }) => run.credentialRotations?.[id]?.rotations > 0 && run.answers?.[revocationPromptId(id)] === undefined)
  .map(({ id, label }) => ({
    id: revocationPromptId(id),
    label: `Has the previous ${label} been revoked at its source?`,
    kind: 'choice',
    required: true,
    options: [{ value: 'yes', label: 'Yes, it is revoked' }, { value: 'no', label: 'Not yet' }],
  }))

export const revocationFindings = (run, credentials) => credentials
  .filter(({ id }) => run.credentialRotations?.[id]?.rotations > 0 && run.answers?.[revocationPromptId(id)] !== 'yes')
  .map(({ label }) => `The previous ${label} must be revoked before this connection is ready`)

/** Dates only; the references themselves stay in the run's secretReferences. */
export const rotationSummary = (run, credentials) => Object.fromEntries(credentials.map(({ envKey, id }) => [envKey, {
  recordedAt: run.credentialRotations?.[id]?.firstRecordedAt || null,
  lastRotatedAt: run.credentialRotations?.[id]?.lastRotatedAt || null,
  rotations: run.credentialRotations?.[id]?.rotations || 0,
}]))
