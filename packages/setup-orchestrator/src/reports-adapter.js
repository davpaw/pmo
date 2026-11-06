/**
 * Saved reports: the vault reference for the key that seals each saved report definition, and how the report designer
 * reaches a model. Setup records the reference, never the key; a deployment reads the key from its secret store into
 * HIGHERED_REPORTS_SEAL_KEY (at least 32 bytes, kept apart from the audit and certificate keys).
 *
 * The seal is an HMAC over a saved definition. A version whose seal does not verify is not run, so a stored report cannot
 * be edited out from under the person who approved it. Replacing the key does not change any report, but every saved
 * version stops verifying under the new key, so the rotation guide says when to do it and what follows.
 *
 * The designer asks for a fast, balanced or careful answer. A model connection may map each to a model by name through
 * HIGHERED_AI_<PRIMARY|BACKUP>_MODEL_FAST, _BALANCED and _CAREFUL. These are names, not secrets, and a tier left empty
 * uses the connection's main model.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const REPORTS_ENV_PROMPTS = Object.freeze({
  HIGHERED_REPORTS_SEAL_KEY: 'reports_seal_key_reference',
})

export const REPORTS_MODEL_TIER_KEYS = Object.freeze(['PRIMARY', 'BACKUP'].flatMap((role) => ['FAST', 'BALANCED', 'CAREFUL'].map((tier) => `HIGHERED_AI_${role}_MODEL_${tier}`)))

const CREDENTIALS = [{ id: REPORTS_ENV_PROMPTS.HIGHERED_REPORTS_SEAL_KEY, envKey: 'HIGHERED_REPORTS_SEAL_KEY', label: 'report seal key' }]

export const REPORTS_ROTATION = Object.freeze({
  HIGHERED_REPORTS_SEAL_KEY: 'Create the new key in the secret store, record its reference here and redeploy at a quiet time. Saved reports signed with the old key stop verifying, so agents stop running them until their owners save the version again and a data steward publishes it. Keep the old key available until that is done, then revoke it.',
})

export const reportsSetupAdapter = {
  id: 'reports-library',
  title: 'Saved reports',
  /** Reports which keys are set, by name only; no value is read into the run. */
  detect({ env = {} } = {}) {
    return { detections: { reportsEnvKeysPresent: ['HIGHERED_REPORTS_SEAL_KEY', ...REPORTS_MODEL_TIER_KEYS].filter((key) => String(env[key] ?? '').trim()) }, suggestions: [] }
  },
  getPrompts(run) {
    const answers = run.answers || {}
    return [
      ...(answers[REPORTS_ENV_PROMPTS.HIGHERED_REPORTS_SEAL_KEY] ? [] : [{
        id: REPORTS_ENV_PROMPTS.HIGHERED_REPORTS_SEAL_KEY, label: 'What vault reference holds the key that seals saved reports?', kind: 'text', required: true, placeholder: 'vault://institution/reports/seal-key',
      }]),
      ...revocationPrompts(run, CREDENTIALS),
    ]
  },
  buildConfig(run) {
    const answers = run.answers || {}
    return { keyReference: answers[REPORTS_ENV_PROMPTS.HIGHERED_REPORTS_SEAL_KEY] || '' }
  },
  install(run) {
    const findings = this.validate(run)
    if (findings.length) return { errors: findings }
    const config = run.moduleConfig?.['reports-library'] || this.buildConfig(run)
    return {
      resources: {
        connectionState: 'configured_not_activated',
        keeping: 'The platform server keeps the saved report library and the metric proposals in its own store and reads them at startup. A store it cannot read stops the server rather than starting empty.',
        scheduling: 'The platform server wakes the report runner every minute. A report runs once for its latest scheduled time, also across a clock change, and a delivery is sent with a stable idempotency key.',
        designer: 'A model drafts a report only from the sentence, with identifiers masked, and only when the person has consented to guidance; otherwise the built-in reader drafts it.',
        modelTiers: 'HIGHERED_AI_<PRIMARY|BACKUP>_MODEL_FAST, _BALANCED and _CAREFUL name the model for each tier; an empty tier uses the connection\'s main model. They are names, not secrets.',
        credentialReferences: { HIGHERED_REPORTS_SEAL_KEY: config.keyReference },
        rotation: rotationSummary(run, CREDENTIALS),
        rotationGuide: { ...REPORTS_ROTATION },
        envKeys: ['HIGHERED_REPORTS_SEAL_KEY', ...REPORTS_MODEL_TIER_KEYS],
      },
    }
  },
  validate(run) {
    const config = run.moduleConfig?.['reports-library'] || this.buildConfig(run)
    const findings = []
    if (checkCredentialReference(config.keyReference)) findings.push('Report seal key must be a vault reference')
    return [...findings, ...revocationFindings(run, CREDENTIALS)]
  },
}
