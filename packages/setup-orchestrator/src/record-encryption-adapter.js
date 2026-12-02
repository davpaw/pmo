/**
 * The record key (step 3.5.11): which vault reference holds the key that encrypts people's records at rest, and, after
 * a rotation, which holds the retired keys that still open older records and backups. Setup records references, never
 * keys; a deployment reads the values from its secret store into HIGHERED_RECORD_KEY (`<key id>:<32 random bytes,
 * base64>`) and HIGHERED_RECORD_KEYS_RETIRED (a comma-separated list in the same form).
 *
 * Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server does not start without
 * the record key. A retired key is not revoked when it is replaced: it stays in the secret store, retired, until no
 * backup sealed with it is kept, because a backup restores only with the keys that sealed it.
 */
import { checkCredentialReference, rotationSummary } from './credential-references.js'

export const RECORD_ENCRYPTION_ENV_PROMPTS = Object.freeze({
  HIGHERED_RECORD_KEY: 'record_key_reference',
  HIGHERED_RECORD_KEYS_RETIRED: 'record_retired_keys_reference',
})
export const RECORD_RESEALED_PROMPT = 'record_key_resealed'

const CREDENTIALS = [{ id: RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEY, envKey: 'HIGHERED_RECORD_KEY', label: 'record encryption key' }]

/** How the key is replaced, stated with the installation so whoever runs it later knows. */
export const RECORD_KEY_ROTATION = Object.freeze({
  HIGHERED_RECORD_KEY: 'Create a new 32-byte key with a new key id in the secret store. Record its reference as the record key, and add the previous key to the retired keys (HIGHERED_RECORD_KEYS_RETIRED), then restart the server: at start it re-seals every record under the new key, one record at a time under that record\'s lock, while it can still open both, and reports how many it re-sealed. Confirm the start-up reported no record left under the old key. Keep the old key retired, never deleted, for as long as any backup sealed with it is kept; remove it only after those backups have expired.',
  HIGHERED_RECORD_KEYS_RETIRED: 'Retired keys only open records and backups sealed with them; nothing new is sealed with them. Remove a retired key only when no record reports it at start and no kept backup was taken while it was active.',
})

/** What the server does with the key, stated with the installation. */
export const RECORD_KEY_ROUTINE = 'Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server refuses to start without HIGHERED_RECORD_KEY. At start it seals any record still in clear and re-seals records under a retired key with the active key. A record sealed under a key that is not configured stops the start and is never overwritten: add the missing key to the retired keys, or restore a backup. In local mode a missing key only warns and records stay in clear.'

/** What to do when a key is lost. */
export const RECORD_KEY_LOSS = 'Records sealed only under a lost key cannot be opened by anyone, including the platform. Restore the key from the secret store\'s own backup if it has one. Otherwise restore the most recent backup taken after the records were re-sealed under a key that still exists, and re-enter what changed since. The server will not start over records it cannot open, so nothing is overwritten while you decide.'

export const recordEncryptionSetupAdapter = {
  id: 'record-encryption',
  title: 'Record encryption key',
  /** Reports whether the keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = String(env.HIGHERED_RECORD_KEY ?? '').trim() !== ''
    const retired = String(env.HIGHERED_RECORD_KEYS_RETIRED ?? '').trim() !== ''
    return {
      detections: { recordKeyPresent: present, retiredRecordKeysPresent: retired },
      suggestions: present ? [] : ['HIGHERED_RECORD_KEY is not set here, so records are stored in clear. That is allowed on a developer machine, but the server will not start in production without it.'],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    const rotated = run.credentialRotations?.[RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEY]?.rotations > 0
    return [
      ...(answers[RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEY] ? [] : [{
        id: RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEY, label: 'What vault reference holds the record encryption key? (a key id and 32 random bytes)', kind: 'text', required: true, placeholder: 'vault://institution/platform/record-key',
      }]),
      ...(rotated && !answers[RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEYS_RETIRED] ? [{
        id: RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEYS_RETIRED, label: 'What vault reference holds the retired record keys, including the one just replaced?', kind: 'text', required: true, placeholder: 'vault://institution/platform/record-keys-retired',
      }] : []),
      ...(rotated && answers[RECORD_RESEALED_PROMPT] === undefined ? [{
        id: RECORD_RESEALED_PROMPT,
        label: 'Has the server started with the new key and reported no record left under the old one?',
        kind: 'choice',
        required: true,
        options: [{ value: 'yes', label: 'Yes, every record is re-sealed' }, { value: 'no', label: 'Not yet' }],
      }] : []),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      keyReference: answers[RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEY] || '',
      retiredKeysReference: answers[RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEYS_RETIRED] || '',
      resealed: answers[RECORD_RESEALED_PROMPT] === 'yes',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['record-encryption'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        requiredOutsideLocalMode: true,
        encrypts: 'the records store (people\'s personal and academic records), in the file store and in Postgres',
        algorithm: 'AES-256-GCM, a fresh nonce per value, bound to its store and storage key',
        startupRoutine: RECORD_KEY_ROUTINE,
        lostKey: RECORD_KEY_LOSS,
        credentialReferences: {
          HIGHERED_RECORD_KEY: config.keyReference,
          ...(config.retiredKeysReference ? { HIGHERED_RECORD_KEYS_RETIRED: config.retiredKeysReference } : {}),
        },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...RECORD_KEY_ROTATION },
        envKeys: Object.keys(RECORD_ENCRYPTION_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['record-encryption'] || this.buildConfig(run)
    const rotated = run.credentialRotations?.[RECORD_ENCRYPTION_ENV_PROMPTS.HIGHERED_RECORD_KEY]?.rotations > 0
    const findings = []
    if (checkCredentialReference(config.keyReference)) findings.push('Record encryption key must be a vault reference')
    if (rotated) {
      if (checkCredentialReference(config.retiredKeysReference)) findings.push('After a rotation the retired record keys must be a vault reference, so older records and backups still open')
      if (!config.resealed) findings.push('Start the server with the new record key and confirm every record was re-sealed before this rotation is complete')
    } else if (config.retiredKeysReference && checkCredentialReference(config.retiredKeysReference)) findings.push('Retired record keys must be a vault reference')
    return findings
  },
}
