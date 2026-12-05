/**
 * Notifications (step 7.3.7): how HigherEd tells people that a decision is needed, made or failed. One GW MCP registry
 * workflow sends email and SMS for the college. Setup records the endpoint, a vault reference for the service credential
 * and the college's confirmation; a deployment reads the values from its secret store into the environment keys below.
 * These names must match the platform server's notification-provider.js (a platform-server test reads this file and fails
 * if they differ). Who is told, by which channel and at which hours is each person's own choice, made in HigherEd with
 * their consent for that channel; setup does not hold addresses or numbers.
 */
import { isConnectionUrl } from '../../../src/contracts/campus-connections.js'
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const NOTIFY_ENV = Object.freeze({ url: 'HIGHERED_NOTIFY_URL', credential: 'HIGHERED_NOTIFY_TOKEN', consent: 'HIGHERED_NOTIFY_CONSENT' })
export const NOTIFY_PROMPTS = Object.freeze({ enabled: 'notify_enabled', url: 'notify_url', credential: 'notify_token_reference', consent: 'notify_consent' })
export const NOTIFY_MESSAGE_SCHEMA = 'highered.notification.v1'
export const NOTIFY_CONSENT_SCOPES = Object.freeze(['notifications:email', 'notifications:sms'])
const WORKFLOW_PATH = /^\/v1\/registry\/workflows\/[A-Za-z0-9_.-]+\/invoke$/
const isNotifyUrl = (value) => isConnectionUrl(value) && WORKFLOW_PATH.test(new URL(value).pathname)
const credentials = (run) => (run.answers?.[NOTIFY_PROMPTS.enabled] === 'yes' ? [{ id: NOTIFY_PROMPTS.credential, envKey: NOTIFY_ENV.credential, label: 'notifications token' }] : [])

export const NOTIFY_ROTATION = 'Create a replacement service token for the messaging workflow at GW MCP, record its new vault reference, restart the platform with the new value, approve a test proposal for a person who chose a channel and confirm the message arrives, then revoke the old token. Until it is configured, approvals still work and messages wait; nobody is contacted.'

export const notificationsSetupAdapter = {
  id: 'notifications', title: 'Approval and outcome notifications',
  detect({ env = {} } = {}) {
    return { detections: { notificationKeysPresent: Object.values(NOTIFY_ENV).filter((name) => Boolean(env[name])) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    const prompts = []
    if (!a[NOTIFY_PROMPTS.enabled]) prompts.push({ id: NOTIFY_PROMPTS.enabled, label: 'Tell approvers and the people concerned by email or SMS when a decision is needed, made or fails?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet: people see decisions in HigherEd only' }, { value: 'yes', label: 'Connect messaging' }] })
    if (a[NOTIFY_PROMPTS.enabled] !== 'yes') return prompts
    if (!a[NOTIFY_PROMPTS.url]) prompts.push({ id: NOTIFY_PROMPTS.url, label: 'What is the HTTPS endpoint of the GW MCP workflow that sends email and SMS?', placeholder: 'https://gateway.college.edu/v1/registry/workflows/highered.notification/invoke', kind: 'text', required: true })
    if (!a[NOTIFY_PROMPTS.credential]) prompts.push({ id: NOTIFY_PROMPTS.credential, label: 'What vault reference holds its service token?', placeholder: 'vault://college/notifications/token', kind: 'text', required: true })
    if (!a[NOTIFY_PROMPTS.consent]) prompts.push({ id: NOTIFY_PROMPTS.consent, label: 'Is the workflow authorized to message staff and students by email and SMS for the college, does it deduplicate by idempotency key, and will people be able to stop messages by withdrawing consent in HigherEd?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, confirmed' }] })
    return [...prompts, ...revocationPrompts(run, credentials(run))]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return { enabled: a[NOTIFY_PROMPTS.enabled] === 'yes', endpoint: a[NOTIFY_PROMPTS.url] || '', tokenReference: a[NOTIFY_PROMPTS.credential] || '', consent: a[NOTIFY_PROMPTS.consent] === 'yes' }
  },
  validate(run) {
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    if (!config.enabled) return []
    const findings = []
    if (!isNotifyUrl(config.endpoint)) findings.push('Notifications: an HTTPS endpoint without credentials, query or fragment is required, and it must be /v1/registry/workflows/<id>/invoke')
    if (checkCredentialReference(config.tokenReference)) findings.push('Notifications: a vault reference is required')
    if (config.consent !== true) findings.push('Notifications: the college must confirm the workflow may message its people')
    return [...findings, ...revocationFindings(run, credentials(run))]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return { resources: {
      inAppReceipts: 'Signed-in people read only their decision outcomes and record durable read receipts. This uses existing platform storage and does not require a delivery destination or grant messaging consent.',
      notificationsState: config.enabled ? 'configured_not_activated' : 'not_connected',
      ...(config.enabled ? {
        endpoint: config.endpoint, schema: NOTIFY_MESSAGE_SCHEMA, envKeys: Object.values(NOTIFY_ENV), consentScopes: [...NOTIFY_CONSENT_SCOPES],
        credentialReferences: { [NOTIFY_ENV.credential]: config.tokenReference },
      } : {}),
      rotation: rotationSummary(run, credentials(run)), rotationGuide: NOTIFY_ROTATION,
      deliveryContract: 'HigherEd POSTs one message at a time to the GW MCP workflow, with the HigherEd service credential and ROLE_SERVICE authorization. The gateway receives requestId, parameters and body; the body holds the message id, its kind (approval requested, decision outcome or action package failed), the channel the person chose (email or sms), the address or number, a subject for email and the text. The text carries a request reference and fixed wording; it never holds a rationale, a payload field or anything a person typed. The message id is the idempotency key: the workflow must deduplicate it and answer { accepted: true, idempotencyKey: <the same key> } in the gateway data envelope. A 2xx without that answer is treated as not sent and is sent again with the same key.',
      failureMode: 'Not configured, refused, unreachable or unconfirmed: the message is retried with backoff, then marked failed with an alert in the ledger. A message is made only for a person who chose a channel in HigherEd, is sent only while they hold the consent for that channel (notifications:email or notifications:sms) and never during their quiet hours, when it waits until they end. Nothing is sent without the configuration and confirmation above.',
    } }
  },
}
