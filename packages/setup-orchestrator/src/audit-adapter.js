/**
 * The audit signing key: which vault reference holds the key that signs every audit entry. Setup records the
 * reference, never the key; a deployment reads the key from its secret store into PLATFORM_AUDIT_HMAC_KEY
 * (at least 32 bytes, kept apart from the certificate signing key and outside the data directory).
 *
 * Outside local mode (NODE_ENV "production", or a PLATFORM_HOST that is not loopback) the server does not start
 * without it; in local mode a missing key only warns. The idle and absolute session limits are recorded by the
 * sign-in adapter (PLATFORM_SESSION_IDLE_SECONDS, PLATFORM_SESSION_MAX_SECONDS), not here, and the server enforces them.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const AUDIT_ENV_PROMPTS = Object.freeze({
  PLATFORM_AUDIT_HMAC_KEY: 'audit_signing_key_reference',
})

const CREDENTIALS = [{ id: AUDIT_ENV_PROMPTS.PLATFORM_AUDIT_HMAC_KEY, envKey: 'PLATFORM_AUDIT_HMAC_KEY', label: 'audit signing key' }]

export const AUDIT_ROTATION = Object.freeze({
  PLATFORM_AUDIT_HMAC_KEY: 'Create the new key in the secret store, record its reference here, redeploy, then revoke the old key. Entries already written were signed with the old key and stop verifying under the new one, so keep the old key in the secret store (retired, used only to verify earlier history) and record the date of the change. Never unset the key to rotate it: outside local mode the server will not start without one.',
})

/** What the server does with the key, stated with the installation so whoever runs it later knows. */
export const AUDIT_KEY_ROUTINE = 'Outside local mode (NODE_ENV production, or a PLATFORM_HOST that is not loopback) the server refuses to start without PLATFORM_AUDIT_HMAC_KEY, and a key shorter than 32 bytes is refused in every mode. In local mode a missing key only warns and the ledger is hash-chained but not signed. Development tokens are never printed or accepted outside local mode.'

export const auditKeySetupAdapter = {
  id: 'audit-signing',
  title: 'Audit signing key',
  /** Reports whether the key is set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    const present = String(env.PLATFORM_AUDIT_HMAC_KEY ?? '').trim() !== ''
    return {
      detections: { auditKeyPresent: present },
      suggestions: present ? [] : ['PLATFORM_AUDIT_HMAC_KEY is not set here. That is allowed on a developer machine, but the server will not start in production without it.'],
    }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[AUDIT_ENV_PROMPTS.PLATFORM_AUDIT_HMAC_KEY] ? [] : [{
        id: AUDIT_ENV_PROMPTS.PLATFORM_AUDIT_HMAC_KEY, label: 'What vault reference holds the audit signing key? (at least 32 random bytes)', kind: 'text', required: true, placeholder: 'vault://institution/platform/audit-signing-key',
      }]),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return { keyReference: answers[AUDIT_ENV_PROMPTS.PLATFORM_AUDIT_HMAC_KEY] || '' }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['audit-signing'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        requiredOutsideLocalMode: true,
        startupRoutine: AUDIT_KEY_ROUTINE,
        credentialReferences: { PLATFORM_AUDIT_HMAC_KEY: config.keyReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...AUDIT_ROTATION },
        sessionLimitsRecordedBy: 'sign-in',
        envKeys: Object.keys(AUDIT_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['audit-signing'] || this.buildConfig(run)
    const findings = []
    if (checkCredentialReference(config.keyReference)) findings.push('Audit signing key must be a vault reference')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
