/**
 * Legal certificate documents: who is named as issuer and which vault reference holds the key that signs them.
 * Setup records the reference, never the key; a deployment reads the key from its secret store into
 * HIGHERED_CERTIFICATE_SIGNING_KEY (at least 32 bytes, kept apart from the audit signing key).
 *
 * A document is signed when it is issued and the signature covers its number, template version, issuer and time.
 * Replacing the key does not change documents already issued, but they stop verifying under the new key, so the
 * rotation guide says to keep the old key for verification until those documents are re-signed or retired.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const CERTIFICATE_ENV_PROMPTS = Object.freeze({
  HIGHERED_CERTIFICATE_ISSUER: 'certificate_issuer_name',
  HIGHERED_CERTIFICATE_SIGNING_KEY: 'certificate_signing_key_reference',
})

const CREDENTIALS = [{ id: CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_SIGNING_KEY, envKey: 'HIGHERED_CERTIFICATE_SIGNING_KEY', label: 'certificate signing key' }]

export const CERTIFICATE_ROTATION = Object.freeze({
  HIGHERED_CERTIFICATE_SIGNING_KEY: 'Create the new key in the secret store, record its reference here, redeploy, then revoke the old key. Documents signed with the old key stop verifying until they are re-signed by Records, so keep the old key available for verification until then.',
})

const ISSUER_NAME = /^[^\u0000-\u001f<>]{3,120}$/

export const certificateSetupAdapter = {
  id: 'certificate-documents',
  title: 'Legal certificate documents',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    return { detections: { certificateEnvKeysPresent: Object.keys(CERTIFICATE_ENV_PROMPTS).filter((key) => String(env[key] ?? '').trim()) }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_ISSUER] ? [] : [{
        id: CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_ISSUER, label: 'Which office is named as the issuer on a certificate?', kind: 'text', required: true, placeholder: 'Office of the Registrar, Northstar College',
      }]),
      ...(answers[CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_SIGNING_KEY] ? [] : [{
        id: CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_SIGNING_KEY, label: 'What vault reference holds the certificate signing key?', kind: 'text', required: true, placeholder: 'vault://institution/records/certificate-signing-key',
      }]),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return {
      issuer: String(answers[CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_ISSUER] || '').trim(),
      keyReference: answers[CERTIFICATE_ENV_PROMPTS.HIGHERED_CERTIFICATE_SIGNING_KEY] || '',
    }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['certificate-documents'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        issuer: config.issuer,
        issuance: 'Only a certificate record Records has conferred, with its transcript entry, can receive a document. Revocation is a Records decision and an audited event.',
        credentialReferences: { HIGHERED_CERTIFICATE_SIGNING_KEY: config.keyReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...CERTIFICATE_ROTATION },
        envKeys: Object.keys(CERTIFICATE_ENV_PROMPTS),
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['certificate-documents'] || this.buildConfig(run)
    const findings = []
    if (!ISSUER_NAME.test(config.issuer)) findings.push('Issuer must name an office, 3 to 120 characters, without markup')
    if (checkCredentialReference(config.keyReference)) findings.push('Certificate signing key must be a vault reference')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
