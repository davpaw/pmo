import { WORKFLOW_CONTROL_POLICY, WORKFLOW_DICTIONARY, WORKFLOW_LIMITS, WORKFLOW_STORE_KEY } from '../../../src/contracts/workflow.js'
export const WORKFLOW_SETUP_GUIDE = 'Use the existing platform records store, encrypted record-key setup and signed audit ledger. Verify durable storage, backups and restoration before use. Map author and independent reviewer roles through the existing identity provider; activation requires its verified recent second factor. Follow the existing record-encryption, audit-signing and sign-in adapters for credential rotation; this module introduces no credential or environment key. Definitions are configuration only; they do not execute work units. At capacity, the institutional workflow owner must review retention with the operator; there is no automatic eviction or disposal endpoint.'
export const workflowSetupAdapter = {
  id: 'workflow', title: 'Governed workflow configuration',
  detect() { return { detections: {}, suggestions: [] } },
  getPrompts(run) {
    return [
      { id: 'workflow_storage_confirmed', label: 'Has the operator verified the existing durable, encrypted records store, signed ledger, backups and restore procedure?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'Verified by the platform operator' }] },
      { id: 'workflow_identity_confirmed', label: 'Are separate workflow authors and reviewers mapped in the existing identity provider, with verified second-factor activation?', kind: 'choice', required: true, options: [{ value: 'confirmed', label: 'Independent roles and step-up verified' }] },
    ].filter(prompt => run.answers?.[prompt.id] !== 'confirmed')
  },
  buildConfig(run) { return { storageConfirmed: run.answers?.workflow_storage_confirmed === 'confirmed', identityConfirmed: run.answers?.workflow_identity_confirmed === 'confirmed' } },
  validate(run) {
    const c = run.moduleConfig?.workflow || this.buildConfig(run)
    return [...(c.storageConfirmed === true ? [] : ['Verify durable encrypted storage, signed audit, backup and restore.']), ...(c.identityConfirmed === true ? [] : ['Verify independent author/reviewer identities and recent second-factor activation.'])]
  },
  install(run) {
    const errors = this.validate(run)
    return errors.length ? { errors } : { resources: { connectionState: 'configured_not_activated', storeKey: WORKFLOW_STORE_KEY, dictionary: WORKFLOW_DICTIONARY, limits: WORKFLOW_LIMITS, policy: WORKFLOW_CONTROL_POLICY, envKeys: [], credentialReferences: {}, instructions: WORKFLOW_SETUP_GUIDE } }
  },
}
