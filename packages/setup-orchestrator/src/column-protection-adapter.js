/**
 * Column keys and hash peppers (step 3.10.17): the data dictionary names, for each encrypted or hashed attribute, the
 * secret reference of its key (`keyRef`). The deployment reads those keys from its secret store into two environment
 * values, each a JSON object keyed by those references:
 *   HIGHERED_COLUMN_KEYS   { "<keyRef>": "<key id>:<32 bytes, base64>[,<retired key id>:<base64>...]" }
 *   HIGHERED_HASH_PEPPERS  { "<keyRef>": "<pepper id>:<32 bytes, base64>[,<retired>...]" }
 * Setup records where each of the two is kept (a vault reference), never a key. Outside local mode the server does not
 * start while a reference the dictionary uses has no key; they are kept apart from the record key (3.5.11).
 */
import { checkCredentialReference, rotationSummary } from './credential-references.js'

export const COLUMN_PROTECTION_ENV_PROMPTS = Object.freeze({
  HIGHERED_COLUMN_KEYS: 'column_keys_reference',
  HIGHERED_HASH_PEPPERS: 'hash_peppers_reference',
})
export const COLUMN_KEYS_RESEALED_PROMPT = 'column_keys_resealed'

const CREDENTIALS = [
  { id: COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_COLUMN_KEYS, envKey: 'HIGHERED_COLUMN_KEYS', label: 'column keys' },
  { id: COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_HASH_PEPPERS, envKey: 'HIGHERED_HASH_PEPPERS', label: 'hash peppers' },
]

/** How the keys are replaced, stated with the installation. */
export const COLUMN_KEY_ROTATION = Object.freeze({
  HIGHERED_COLUMN_KEYS: 'For the reference being rotated, put a new key with a new id first in its list and keep the old key after it, then restart: at start the server re-seals every protected column of the published records under the new key, one dataset at a time under its lock, while the old key still opens them. Confirm the start reported the re-seal, then keep the old key listed for as long as any backup sealed with it is kept.',
  HIGHERED_HASH_PEPPERS: 'Put a new pepper with a new id first and keep the old one after it. A hash cannot be recomputed without the value, so values hashed under the old pepper keep matching through it until they are sent again; never remove a pepper while a stored hash was made with it.',
})

export const COLUMN_KEY_ROUTINE = 'Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server refuses to start while a key reference the data dictionary uses has no key in HIGHERED_COLUMN_KEYS or HIGHERED_HASH_PEPPERS. At start it seals protected columns still in clear and re-seals those under a retired column key. Published records whose columns are sealed do not open without their keys, and the start stops rather than show them sealed. In local mode missing keys only warn and the columns stay in clear inside the sealed records store.'

export const columnProtectionSetupAdapter = {
  id: 'column-protection',
  title: 'Column keys and hash peppers',
  /** Reports whether the values are set, by name only. */
  detect({ env = {} } = {}) {
    const columns = String(env.HIGHERED_COLUMN_KEYS ?? '').trim() !== ''
    const peppers = String(env.HIGHERED_HASH_PEPPERS ?? '').trim() !== ''
    return {
      detections: { columnKeysPresent: columns, hashPeppersPresent: peppers },
      suggestions: columns ? [] : ['HIGHERED_COLUMN_KEYS is not set here, so dictionary-protected columns are stored in clear inside the records store. That is allowed on a developer machine only.'],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const rotated = run.credentialRotations?.[COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_COLUMN_KEYS]?.rotations > 0
    return [
      ...(answers[COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_COLUMN_KEYS] ? [] : [{
        id: COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_COLUMN_KEYS, label: 'What vault reference holds the column keys (a key for each key reference the data dictionary names)?', kind: 'text', required: true, placeholder: 'vault://institution/platform/column-keys',
      }]),
      ...(answers[COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_HASH_PEPPERS] ? [] : [{
        id: COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_HASH_PEPPERS, label: 'What vault reference holds the hash peppers?', kind: 'text', required: true, placeholder: 'vault://institution/platform/hash-peppers',
      }]),
      ...(rotated && answers[COLUMN_KEYS_RESEALED_PROMPT] === undefined ? [{
        id: COLUMN_KEYS_RESEALED_PROMPT,
        label: 'Has the server started with the new column keys and reported the protected columns re-sealed?',
        kind: 'choice',
        required: true,
        options: [{ value: 'yes', label: 'Yes, the columns are re-sealed' }, { value: 'no', label: 'Not yet' }],
      }] : []),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      columnKeysReference: answers[COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_COLUMN_KEYS] || '',
      hashPeppersReference: answers[COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_HASH_PEPPERS] || '',
      resealed: answers[COLUMN_KEYS_RESEALED_PROMPT] === 'yes',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['column-protection'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        requiredOutsideLocalMode: true,
        protects: 'the columns the data dictionary declares encrypted or hashed, in published records',
        startupRoutine: COLUMN_KEY_ROUTINE,
        credentialReferences: { HIGHERED_COLUMN_KEYS: config.columnKeysReference, HIGHERED_HASH_PEPPERS: config.hashPeppersReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...COLUMN_KEY_ROTATION },
        envKeys: Object.keys(COLUMN_PROTECTION_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['column-protection'] || this.buildConfig(run)
    const findings = []
    if (checkCredentialReference(config.columnKeysReference)) findings.push('Column keys must be a vault reference')
    if (checkCredentialReference(config.hashPeppersReference)) findings.push('Hash peppers must be a vault reference')
    if (run.credentialRotations?.[COLUMN_PROTECTION_ENV_PROMPTS.HIGHERED_COLUMN_KEYS]?.rotations > 0 && !config.resealed) findings.push('Start the server with the new column keys and confirm the columns were re-sealed before this rotation is complete')
    return findings
  },
}
