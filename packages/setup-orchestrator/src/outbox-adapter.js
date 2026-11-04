/**
 * Action outbox (step 7.3.2): where HigherEd hands an approved proposal to the office that carries it out. One GW MCP registry
 * workflow receives action packages for the registrar, student accounts, financial aid, the ID office and the other owners.
 * Setup records the endpoint, a vault reference for the service credential and the college's confirmation; a deployment
 * reads the values from its secret store into the environment keys below. These names must match the platform server's
 * outbox-destination.js (a platform-server test reads this file and fails if they differ).
 */
import { isConnectionUrl } from '../../../src/contracts/campus-connections.js'
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const OUTBOX_ENV = Object.freeze({ url: 'HIGHERED_OUTBOX_URL', credential: 'HIGHERED_OUTBOX_TOKEN', consent: 'HIGHERED_OUTBOX_CONSENT' })
export const OUTBOX_PROMPTS = Object.freeze({ enabled: 'outbox_enabled', url: 'outbox_url', credential: 'outbox_token_reference', consent: 'outbox_consent' })
export const OUTBOX_PACKAGE_SCHEMA = 'highered.action-package.v1'
const WORKFLOW_PATH = /^\/v1\/registry\/workflows\/[A-Za-z0-9_.-]+\/invoke$/
const isOutboxUrl = (value) => isConnectionUrl(value) && WORKFLOW_PATH.test(new URL(value).pathname)
const credentials = (run) => (run.answers?.[OUTBOX_PROMPTS.enabled] === 'yes' ? [{ id: OUTBOX_PROMPTS.credential, envKey: OUTBOX_ENV.credential, label: 'action outbox token' }] : [])

export const OUTBOX_ROTATION = 'Create a replacement service token for the outbox workflow at GW MCP, record its new vault reference, restart the platform with the new value, approve a test proposal and confirm its package is acknowledged, then revoke the old token. Until it is configured, approved proposals are still recorded and their packages wait with an alert; nothing is sent.'

export const outboxSetupAdapter = {
  id: 'action-outbox', title: 'Approved action outbox',
  detect({ env = {} } = {}) {
    return { detections: { outboxKeysPresent: Object.values(OUTBOX_ENV).filter((key) => Boolean(env[key])) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    const prompts = []
    if (!a[OUTBOX_PROMPTS.enabled]) prompts.push({ id: OUTBOX_PROMPTS.enabled, label: 'Send approved proposals to the offices that carry them out?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet: packages will wait' }, { value: 'yes', label: 'Connect the outbox' }] })
    if (a[OUTBOX_PROMPTS.enabled] !== 'yes') return prompts
    if (!a[OUTBOX_PROMPTS.url]) prompts.push({ id: OUTBOX_PROMPTS.url, label: 'What is the HTTPS endpoint of the GW MCP workflow that receives action packages?', placeholder: 'https://gateway.college.edu/v1/registry/workflows/highered.action-package/invoke', kind: 'text', required: true })
    if (!a[OUTBOX_PROMPTS.credential]) prompts.push({ id: OUTBOX_PROMPTS.credential, label: 'What vault reference holds its service token?', placeholder: 'vault://college/action-outbox/token', kind: 'text', required: true })
    if (!a[OUTBOX_PROMPTS.consent]) prompts.push({ id: OUTBOX_PROMPTS.consent, label: 'Have the registrar, student accounts, financial aid, the ID office and the other receiving offices agreed to receive these packages, and does the workflow deduplicate by idempotency key?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, confirmed' }] })
    return [...prompts, ...revocationPrompts(run, credentials(run))]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return { enabled: a[OUTBOX_PROMPTS.enabled] === 'yes', endpoint: a[OUTBOX_PROMPTS.url] || '', tokenReference: a[OUTBOX_PROMPTS.credential] || '', consent: a[OUTBOX_PROMPTS.consent] === 'yes' }
  },
  validate(run) {
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    if (!config.enabled) return []
    const findings = []
    if (!isOutboxUrl(config.endpoint)) findings.push('Action outbox: an HTTPS endpoint without credentials, query or fragment is required, and it must be /v1/registry/workflows/<id>/invoke')
    if (checkCredentialReference(config.tokenReference)) findings.push('Action outbox: a vault reference is required')
    if (config.consent !== true) findings.push('Action outbox: the receiving offices must confirm they accept these packages')
    return [...findings, ...revocationFindings(run, credentials(run))]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return { resources: {
      outboxState: config.enabled ? 'configured_not_activated' : 'not_connected',
      ...(config.enabled ? {
        endpoint: config.endpoint, schema: OUTBOX_PACKAGE_SCHEMA, envKeys: Object.values(OUTBOX_ENV),
        credentialReferences: { [OUTBOX_ENV.credential]: config.tokenReference },
      } : {}),
      rotation: rotationSummary(run, credentials(run)), rotationGuide: OUTBOX_ROTATION,
      deliveryContract: 'After approval HigherEd POSTs one action package per outbox step to the GW MCP workflow, with the HigherEd service credential and ROLE_SERVICE authorization. The gateway receives requestId, parameters and body; the body holds the package id, proposal id, work unit, recipient, subject id, the approvers with their roles and times, the policy versions and identifier-only fields; it never holds rationale or other free text, and fields are withheld entirely for protected workspaces. The package id is the idempotency key: the receiver must deduplicate it and answer { accepted: true, idempotencyKey: <the same key> } in the gateway data envelope. A 2xx without that answer is treated as handed over but not confirmed and is sent again with the same key.',
      failureMode: 'Not configured, refused, unreachable or unconfirmed: the proposal stays approved, the package is retried with backoff, then reported as failed with an alert for the administrator, who can retry it. Nothing is sent without the configuration and confirmation above, and nothing is executed by HigherEd itself.',
    } }
  },
}
